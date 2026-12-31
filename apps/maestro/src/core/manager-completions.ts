// `270`: what the manager reply box completes, for ONE project root (the manager's, never the project open in
// the app). Easy wins only: the same readers the /skills and /agents pages use (`discoverSkills`,
// `discoverAgents`, both already root-parameterised), the project's and the user's `.claude/commands` markdown
// files, and the files git tracks under the root. Nothing checks that a referenced file still exists.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseFrontmatter } from "@repo/claude-fs";

import type {
  CompletionEntry,
  ManagerCompletions,
  ManagerCompletionsResult,
  OtherSession,
  SessionReplyRef,
} from "./contracts.js";
import { discoverAgents, discoverSkills, listTrackedFiles } from "./discovery.js";
import type { HerdrPane, HerdrPort } from "./herdr-client.js";
import { resolveManagerTarget } from "./manager-page.js";
import { gitRootOf } from "./managers.js";
import { parseSessionReplyRef } from "./session-reply.js";
import { resolveWorkerTarget, workerReplyPane } from "./worker-conversation.js";
import { isLinkedWorktree, mainCheckoutRoot, worktreePathFor } from "./worktree.js";

export type { CompletionEntry, ManagerCompletions, ManagerCompletionsResult };

/** The most tracked files one answer carries; a bigger repository is cut (`filesTruncated`). */
export const COMPLETION_FILES_MAX = 20_000;

/**
 * Claude Code's custom slash commands in `dir` (`.claude/commands`): every `*.md`, a subfolder joining the
 * name with `:` (`git/commit.md` is `git:commit`), the description from the frontmatter. A missing or
 * unreadable folder or file is skipped, never a throw.
 */
export function readCommandsFromDir(dir: string): { name: string; description: string }[] {
  const out: { name: string; description: string }[] = [];
  const walk = (at: string, prefix: string[]): void => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(at, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (e.isDirectory()) {
        walk(path.join(at, e.name), [...prefix, e.name]);
      } else if (e.isFile() && e.name.endsWith(".md")) {
        let description = "";
        try {
          description = parseFrontmatter(fs.readFileSync(path.join(at, e.name), "utf8")).description ?? "";
        } catch {
          continue;
        }
        out.push({ name: [...prefix, e.name.slice(0, -3)].join(":"), description });
      }
    }
  };
  walk(dir, []);
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

export interface CompletionOptions {
  /** The bundled Maestro subagents' folder, as the /agents page passes it (`bundledAgentsDir()` in main). */
  bundledAgentsDir: string | null;
  /** The user's home, for `~/.claude/commands` and the skill disable rules. Defaults to `os.homedir()`. */
  homeDir?: string;
  /**
   * `435`: herdr, for a session key (a non-epic manager is checked against the live panes, as the page checks it).
   * Omitted, a session key resolves only through the records (an ended manager a lone-task scope records).
   */
  herdr?: HerdrPort;
}

/**
 * The reply box's lists for `projectRoot`: `slash` (skills from `discoverSkills`, then commands, the project's
 * before the user's; a name already listed is dropped), `agents` (`discoverAgents`) and `files` (`git ls-files`
 * under the root, sorted, at most `COMPLETION_FILES_MAX`). A root with none of these answers empty lists.
 */
export async function readCompletions(projectRoot: string, opts: CompletionOptions): Promise<ManagerCompletions> {
  const home = opts.homeDir ?? os.homedir();
  const [skills, agents, tracked] = await Promise.all([
    discoverSkills(projectRoot, home),
    discoverAgents(projectRoot, opts.bundledAgentsDir),
    listTrackedFiles(projectRoot),
  ]);
  const slash: CompletionEntry[] = [];
  const seen = new Set<string>();
  const add = (entry: CompletionEntry): void => {
    if (seen.has(entry.name)) return;
    seen.add(entry.name);
    slash.push(entry);
  };
  for (const s of skills) add({ name: s.id, description: s.description, source: s.source, kind: "skill" });
  for (const [dir, source] of [
    [path.join(projectRoot, ".claude", "commands"), "project"],
    [path.join(home, ".claude", "commands"), "user"],
  ] as const) {
    for (const c of readCommandsFromDir(dir))
      add({ name: c.name, description: c.description, source, kind: "command" });
  }
  const files = [...tracked].sort();
  return {
    slash,
    agents: agents.map((a) => ({ name: a.id, description: a.description, source: a.source, kind: "agent" })),
    files: files.slice(0, COMPLETION_FILES_MAX),
    filesTruncated: files.length > COMPLETION_FILES_MAX,
  };
}

/**
 * `managers:completions`: the lists for the project of the manager `key` names (an epic key, or `435`'s session
 * key), resolved the way the page resolves it (`resolveManagerTarget`). The renderer never sends a path; an unknown
 * key answers `unknown` and nothing is read.
 */
export async function loadManagerCompletions(key: unknown, opts: CompletionOptions): Promise<ManagerCompletionsResult> {
  let panes: HerdrPane[] | null = null;
  if (opts.herdr) {
    try {
      panes = await opts.herdr.listPanes();
    } catch {
      panes = null;
    }
  }
  const at = resolveManagerTarget(key, panes);
  if (!at) return { ok: false, reason: "unknown", message: `No manager is known by "${String(key)}".` };
  return { ok: true, projectRoot: at.projectRoot, completions: await readCompletions(at.projectRoot, opts) };
}

/** `454`: the task's linked worktree of `projectRoot` (`<repo>-task-<NNN>`), when it exists as one. Never throws. */
function taskWorktreeOf(projectRoot: string, task: string | undefined): string | null {
  if (!task) return null;
  try {
    const at = worktreePathFor(projectRoot, path.basename(task));
    return at && fs.existsSync(at) && isLinkedWorktree(at) && mainCheckoutRoot(at) === projectRoot ? at : null;
  } catch {
    return null;
  }
}

/**
 * `454`: the reply box's lists for a worker's tab or an other session's page, for that session's own checkout root (a
 * linked worktree included): a host worker's live pane's checkout, else its task's worktree, else its main checkout;
 * an other session's worktree, else its main checkout. `otherSessions`: the list computed now, from `panes`.
 * `unknown`: the ref names no ongoing worker or listed session.
 */
export async function loadSessionCompletions(
  rawRef: unknown,
  opts: CompletionOptions & {
    herdr: HerdrPort;
    otherSessions: (panes: HerdrPane[] | null) => Promise<OtherSession[]> | OtherSession[];
  }
): Promise<ManagerCompletionsResult> {
  const ref: SessionReplyRef | null = parseSessionReplyRef(rawRef);
  if (!ref) return { ok: false, reason: "unknown", message: "That chat is not known." };
  let panes: HerdrPane[] | null = null;
  try {
    panes = await opts.herdr.listPanes();
  } catch {
    panes = null;
  }
  let root: string;
  if (ref.kind === "worker") {
    const found = resolveWorkerTarget(ref.key, ref.worker, panes);
    if (!found.ok) return { ok: false, reason: "unknown", message: found.message };
    const { manager, ongoing } = found.target;
    const replyPane = ongoing.worker.runtime === "host" ? workerReplyPane(found.target, panes) : null;
    const live = replyPane?.ok ? gitRootOf(replyPane.pane.cwd) : null;
    root = live ?? taskWorktreeOf(manager.projectRoot, ongoing.worker.task) ?? manager.projectRoot;
  } else {
    let sessions: OtherSession[] = [];
    try {
      sessions = await opts.otherSessions(panes);
    } catch {
      sessions = [];
    }
    const session = sessions.find((s) => s.id === ref.id);
    if (!session) return { ok: false, reason: "unknown", message: "That session is not live any more." };
    root = session.worktree ?? session.projectRoot;
  }
  return { ok: true, projectRoot: root, completions: await readCompletions(root, opts) };
}
