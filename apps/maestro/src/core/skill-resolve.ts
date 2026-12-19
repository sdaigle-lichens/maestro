// Resolves a project skill id to the `SKILL.md` it was recorded from — the runtime half of the
// tree walk `discoverProjectSkillsTree` (app) and `discoverProjectSkillIds` (terminal installer)
// already do at install/seed time (`056`).
//
// `skills_available` holds bare ids, and the Skill tool only indexes the repository ROOT's
// `.claude/skills` plus installed plugins — not a nested `.claude/skills` living beside the code
// it documents elsewhere in a monorepo. A hook or a template telling an agent to "load X with the
// Skill tool" is wrong for exactly those nested ids, and this module is the fallback: given the
// id, walk the same tree the discovery functions walk and hand back the file to `Read` directly.
//
// One walk, three callers: `maestro-resolve-skill-path.cjs` (a project-copied CLI a hook or the
// orchestrator template can shell out to), `maestro-inject-agent-context.js` (checks each
// `loaded_skills`/`referenced_skills` id inline), and `discoverProjectSkillIds` in
// `maestro-install.js` (the terminal installer's own id-only walk, refactored onto this rather
// than keeping a second copy). `discoverProjectSkillsTree` (the app's own, async, richer-shaped
// sibling in `discovery.ts`) is left as it is — this module doesn't replace it, it gives the
// synchronous, `fs`-only walk a `lib/maestro-session.cjs` consumer can run with no workspace
// dependencies.

import fs from "node:fs";
import path from "node:path";
import { skillSearchDirs } from "./fs-scan.js";
import { collectAgentSkills, resolveSearchList } from "./success-path.js";
import type { MaestroConfigV3, MaestroSession } from "./types.js";

const FRONTMATTER_NAME_RE = /^---\s*[\s\S]*?\bname:\s*(\S+)[\s\S]*?---/;

/** One skill id, and every `.claude/skills/<dir>` (project-relative) it was found under. */
export interface ProjectSkillEntry {
  id: string;
  /** In walk order — `skillSearchDirs`' order, root first then depth-first. `dirs[0]` is the winner. */
  dirs: string[];
}

/**
 * Every project skill id in the tree, root-wins on a collision — the SAME order
 * `discoverProjectSkillsTree` walks, so this can never disagree with it about which directory an
 * id resolves to. A collision is reported by returning every directory that claimed the id, in
 * walk order, rather than silently keeping only the winner: a caller decides whether and how to
 * surface it (see `discoverProjectSkillIds` in `maestro-install.js`).
 */
export function walkProjectSkillIds(root: string): ProjectSkillEntry[] {
  const byId = new Map<string, string[]>();
  for (const skillsDir of skillSearchDirs(root)) {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(skillsDir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      let id = entry.name;
      try {
        const text = fs.readFileSync(path.join(skillsDir, entry.name, "SKILL.md"), "utf8");
        const match = text.match(FRONTMATTER_NAME_RE);
        if (match) id = match[1];
      } catch {
        // No SKILL.md, or unreadable — fall back to the directory name.
      }
      const relDir = path.relative(root, path.join(skillsDir, entry.name));
      const dirs = byId.get(id);
      if (dirs) dirs.push(relDir);
      else byId.set(id, [relDir]);
    }
  }
  return Array.from(byId, ([id, dirs]) => ({ id, dirs }));
}

/**
 * The `SKILL.md` path a project skill id was recorded from — the same directory `walkProjectSkillIds`
 * would report as the winner for a collision (root-wins, never a fresh search's first match) — or
 * `null` when the id isn't a project skill at all (a plugin skill, a typo, one that moved). `null`
 * is an ordinary answer, never a failure: a caller injecting this into an agent's context must not
 * treat it as one.
 */
export function resolveProjectSkillPath(root: string, id: string): string | null {
  if (!root || !id) return null;
  const entry = walkProjectSkillIds(root).find((e) => e.id === id);
  if (!entry) return null;
  return path.join(root, entry.dirs[0], "SKILL.md");
}

/**
 * Is `skillPath` (as returned by `resolveProjectSkillPath`) under the repository ROOT's own
 * `.claude/skills` — the one directory the Skill tool actually indexes, alongside installed
 * plugins? `false` means the id is only reachable by reading the file directly.
 */
export function isRootSkillPath(root: string, skillPath: string): boolean {
  const skillDir = path.dirname(skillPath);
  const rootSkillsDir = path.join(root, ".claude", "skills");
  return path.dirname(skillDir) === rootSkillsDir;
}

// ── `358`: an injected skill's SKILL.md as a path a confined agent can Read where it runs ──────────
//
// A channel-only agent (reviewer, refactor and their forks) has tools.Skill refused in a Code Mode
// snippet (the 223 default-deny check in repl-code.ts): a skill load can run a skill body's shell lines
// and apply its allowed-tools, exactly what that check refuses. It reads the skill's SKILL.md instead.
// Each id is resolved per root, in the order given (the agent's own worktree first, then the project
// folder, then the main checkout: the reasoning channel paths use, the first that holds the id and whose
// file is readable there wins). A skill no root holds (a plugin skill in the user's plugin cache, outside
// the project, which a Docker worker cannot reach either) gets no path: it is named as not readable there.

/** Where an agent can read one injected skill's `SKILL.md`; `path` is absolute, or null when it cannot. */
export interface SkillReadPath {
  id: string;
  path: string | null;
}

function readableFile(p: string): boolean {
  try {
    if (!fs.statSync(p).isFile()) return false;
    fs.accessSync(p, fs.constants.R_OK);
    return true;
  } catch {
    return false;
  }
}

/**
 * Each id's absolute `SKILL.md` path under the first root that holds the id as a project skill (nested
 * ids resolve to their nested folder, root-wins as `resolveProjectSkillPath`) and whose file is a
 * readable regular file, or `path: null` when no root does. Each root is walked once, only when needed.
 */
export function skillReadPaths(roots: readonly (string | null | undefined)[], ids: readonly string[]): SkillReadPath[] {
  const seen = new Set<string>();
  const usable: string[] = [];
  for (const r of roots) {
    if (typeof r !== "string" || r === "") continue;
    const abs = path.resolve(r);
    if (seen.has(abs)) continue;
    seen.add(abs);
    usable.push(abs);
  }
  const walks = new Map<string, ProjectSkillEntry[]>();
  const walkOf = (root: string): ProjectSkillEntry[] => {
    let w = walks.get(root);
    if (!w) {
      w = walkProjectSkillIds(root);
      walks.set(root, w);
    }
    return w;
  };
  return ids.map((id) => {
    if (id && !id.includes(":")) {
      for (const root of usable) {
        const entry = walkOf(root).find((e) => e.id === id);
        if (!entry) continue;
        const file = path.join(root, entry.dirs[0] as string, "SKILL.md");
        if (readableFile(file)) return { id, path: file };
      }
    }
    return { id, path: null };
  });
}

/** One line per skill: the path to Read, or that it is not readable where the agent runs (no path). */
export function skillReadLines(entries: readonly SkillReadPath[]): string {
  return entries
    .map((e) =>
      e.path
        ? `- \`${e.id}\`: Read \`${e.path}\``
        : `- \`${e.id}\`: not readable where you run (not a project skill: a plugin skill in the user's plugin cache, outside this project); no path`
    )
    .join("\n");
}

/**
 * `358`: the skill ids the agent-context hook injects for `agentType` (loaded first, then referenced), by
 * the same walk (`resolveSearchList` + `collectAgentSkills`). Empty when the config is not v3.
 */
export function injectedSkillIds(
  cfg: Partial<MaestroConfigV3> | null | undefined,
  session: Partial<MaestroSession> | null | undefined,
  agentType: string | null | undefined
): string[] {
  if (!cfg || cfg.version !== 3) return [];
  const { searchList } = resolveSearchList(cfg, session ?? null);
  const { loaded, referenced } = collectAgentSkills(searchList, cfg.workflow_instances, agentType);
  return [...loaded, ...referenced];
}
