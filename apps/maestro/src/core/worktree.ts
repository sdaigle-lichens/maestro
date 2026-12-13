// Git-worktree isolation for concurrent sessions (`074`) — the pure, `fs`/`path`-only half.
//
// When a session claims a task while ANOTHER live session already holds a claim in the same
// repository, the orchestrator does that task's work in a sibling git worktree on its own branch
// (see `maestro-task-status.cjs worktree`). Two roots then stop being the same directory:
//
//   queue root  — where `status.json` and `claims/` live. ALWAYS the main checkout, so a claim or a
//                 close made from inside a worktree is seen by every session and by the app.
//   state root  — where this session's gitignored `maestro_sessions/<id>/` lives, and where its
//                 agents work. The worktree, once one exists for the session.
//
// `mainCheckoutRoot` is the queue-root half: given any checkout root it answers "which working tree
// owns the queue". The state-root half is the pointer in session-paths.ts (`worktree.json`).
//
// No process spawning and no git binary here: a linked worktree's `.git` is a FILE reading
// `gitdir: <main>/.git/worktrees/<name>`, which is enough to find the main checkout. Creating a
// worktree needs the git binary and lives in the CLI, not here.

import fs from "node:fs";
import path from "node:path";

/** What the CLI records, in the main checkout's session directory, once a session has a worktree. */
export interface WorktreePointer {
  /** Absolute path of the worktree. */
  path: string;
  /** Branch the worktree is on. */
  branch: string;
  /** The task file this worktree was created for. */
  task: string;
  /** Absolute path of the main checkout that owns the queue. */
  main_root: string;
  created_at: string;
}

/** The zero-padded number at the front of a task filename (`074-foo.md` -> `074`), or `null`. */
export function taskNumber(filename: string): string | null {
  const m = /^(\d+)-/.exec(path.basename(filename));
  return m ? (m[1] as string) : null;
}

/** `task-074` — the branch a task's worktree is created on. `null` for a filename with no number. */
export function worktreeBranchFor(filename: string): string | null {
  const n = taskNumber(filename);
  return n ? `task-${n}` : null;
}

/** `<parent>/<repo>-task-074` — a SIBLING of the main checkout, named after the repo and the task. */
export function worktreePathFor(mainRoot: string, filename: string): string | null {
  const n = taskNumber(filename);
  if (!n) return null;
  return path.join(path.dirname(mainRoot), `${path.basename(mainRoot)}-task-${n}`);
}

/** Eight lowercase alphanumerics taken from a session id, or `null` when it has none. */
function shortSessionId(sessionId: string): string | null {
  const s = sessionId
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .slice(0, 8);
  return s || null;
}

/**
 * `freeform-1a2b3c4d` (`103`) — the branch a freeform run's worktree is created on. A freeform run has
 * no task number, so the name comes from its session id. `null` for an id with no usable characters.
 */
export function freeformBranchFor(sessionId: string): string | null {
  const s = shortSessionId(sessionId);
  return s ? `freeform-${s}` : null;
}

/** True iff `name` is a branch `freeformBranchFor` could have produced (what `merge` accepts for a freeform worktree). */
export function isFreeformBranch(name: string): boolean {
  return /^freeform-[a-z0-9]{1,8}$/.test(name);
}

/** `<parent>/<repo>-freeform-1a2b3c4d` — a SIBLING of the main checkout, like a task worktree. */
export function freeformWorktreePathFor(mainRoot: string, sessionId: string): string | null {
  const branch = freeformBranchFor(sessionId);
  return branch ? path.join(path.dirname(mainRoot), `${path.basename(mainRoot)}-${branch}`) : null;
}

/**
 * The main checkout owning `dir`'s repository: `dir` itself unless it is a LINKED worktree (its
 * `.git` is a file pointing into `<main>/.git/worktrees/<name>`). Anything unreadable or unexpected
 * answers `dir`, so a non-git folder or a main checkout behaves exactly as before.
 */
export function mainCheckoutRoot(dir: string): string {
  const gitEntry = path.join(dir, ".git");
  try {
    if (!fs.statSync(gitEntry).isFile()) return dir;
    const text = fs.readFileSync(gitEntry, "utf8");
    const m = /^gitdir:\s*(.+?)\s*$/m.exec(text);
    if (!m) return dir;
    const gitDir = path.resolve(dir, m[1] as string);
    // <common>/worktrees/<name>
    if (path.basename(path.dirname(gitDir)) !== "worktrees") return dir;
    const common = path.dirname(path.dirname(gitDir));
    if (path.basename(common) !== ".git") return dir;
    return path.dirname(common);
  } catch {
    return dir;
  }
}

/** True iff `dir` is a linked worktree (not the main checkout). */
export function isLinkedWorktree(dir: string): boolean {
  return mainCheckoutRoot(dir) !== dir;
}

/** `281`: a task folder whose `.git` file names an admin directory that no longer exists. */
export interface BrokenRegistration {
  /** The task worktree folder, e.g. `<parent>/<repo>-task-281`. */
  folder: string;
  /** The task's branch (`task-281`). */
  branch: string;
  /** The missing `<main>/.git/worktrees/<name>` the folder's `.git` file points to. */
  gitdir: string;
}

/**
 * `281`: the task worktree folders of `mainRoot` (siblings named `<repo>-task-<NNN>`) whose `.git` file
 * points to an admin directory that is gone. Git cannot run in such a folder ("not a git repository"),
 * so uncommitted work in it is stranded until someone recovers it. `fs`/`path` only.
 */
export function brokenRegistrations(mainRoot: string): BrokenRegistration[] {
  const parent = path.dirname(mainRoot);
  const prefix = `${path.basename(mainRoot)}-task-`;
  let names: string[];
  try {
    names = fs.readdirSync(parent);
  } catch {
    return [];
  }
  const found: BrokenRegistration[] = [];
  for (const name of names.sort()) {
    const m = /^(\d+)$/.exec(name.slice(prefix.length));
    if (!name.startsWith(prefix) || !m) continue;
    const folder = path.join(parent, name);
    try {
      if (!fs.statSync(path.join(folder, ".git")).isFile()) continue;
      const text = fs.readFileSync(path.join(folder, ".git"), "utf8");
      const g = /^gitdir:\s*(.+?)\s*$/m.exec(text);
      if (!g) continue;
      const gitdir = path.resolve(folder, g[1] as string);
      if (path.basename(path.dirname(gitdir)) !== "worktrees" || fs.existsSync(gitdir)) continue;
      found.push({ folder, branch: `task-${m[1]}`, gitdir });
    } catch {
      // no `.git` entry or unreadable: not a broken registration
    }
  }
  return found;
}

function shq(s: string): string {
  return `'${s.replace(/'/g, `'\\''`)}'`;
}

/**
 * `281`: the exact shell commands that rebuild a task worktree whose admin directory is gone.
 * `git worktree repair` alone cannot recreate a deleted admin directory. The uncommitted work is saved
 * first, as a patch from a TEMPORARY index (the folder's own index went with the admin directory), then
 * the task branch is checked out in a new folder, the patch is applied there, the folders are swapped
 * and `git worktree repair` points the new registration at the original path.
 *
 * `recoverDir` is the folder that holds the saved patch and temporary index. It defaults to
 * `/tmp/maestro-recover-<branch>`, which is what the user is shown (they run the commands on the host);
 * `301`: a caller that runs them inside a sandbox, where only its TMPDIR is writable, passes its own.
 */
export function recoveryCommands(
  mainRoot: string,
  b: BrokenRegistration,
  recoverDir = `/tmp/maestro-recover-${b.branch}`
): string[] {
  const gitDir = path.join(mainRoot, ".git");
  const tmp = recoverDir;
  const idx = `GIT_INDEX_FILE=${shq(`${tmp}/index`)} git --git-dir=${shq(gitDir)} --work-tree=${shq(b.folder)}`;
  const fresh = `${b.folder}.new`;
  return [
    `rm -rf ${shq(tmp)} && mkdir -p ${shq(tmp)}`,
    `${idx} read-tree ${b.branch}`,
    `${idx} add -A`,
    `${idx} diff --cached --binary ${b.branch} > ${shq(`${tmp}/work.patch`)}`,
    `git -C ${shq(mainRoot)} worktree add ${shq(fresh)} ${b.branch}`,
    `git -C ${shq(fresh)} apply --index ${shq(`${tmp}/work.patch`)}`,
    `mv ${shq(b.folder)} ${shq(`${b.folder}.broken`)} && mv ${shq(fresh)} ${shq(b.folder)}`,
    `git -C ${shq(mainRoot)} worktree repair ${shq(b.folder)}`,
    `git -C ${shq(b.folder)} status`,
  ];
}

/** `281`: the report for one broken registration, recovery commands included; shared by every caller. */
export function formatBrokenRegistration(mainRoot: string, b: BrokenRegistration): string {
  return [
    `Maestro tasks: BROKEN WORKTREE ${b.folder}: its .git file points to ${b.gitdir}, which no longer exists, so git fails there ("not a git repository") and its uncommitted work cannot be committed. Nothing was changed. To recover (run on the host, in order; the old folder is kept as ${b.folder}.broken, where ignored files such as node_modules stay):`,
    ...recoveryCommands(mainRoot, b).map((c) => `  ${c}`),
  ].join("\n");
}
