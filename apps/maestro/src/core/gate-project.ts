// Which project is a hook payload about? (`190`)
//
// A hook payload's `cwd` is wherever the session currently is: the checkout root, any folder below
// it (`apps/web/`, even one with its own `.claude/`), a task worktree, or a folder below that. A
// hook that builds `<cwd>/.claude/...` finds no session state from a subfolder. Every walk from a
// folder up to its project or checkout lives here. Two lookups sit on top of it, because a gate and
// a writer need different answers:
//
//   - Gates READ (`projectRootCandidates` + `locateSessions`): every ancestor of the payload's `cwd`
//     (and of `CLAUDE_PROJECT_DIR`, which covers a session that moved outside the project), plus the
//     main checkout of any linked worktree among them. Session state is looked up by session id in
//     each, so walking further up than needed costs nothing: another project holds no directory for
//     this session. All records are returned, and unreadable ones are reported.
//   - Writers pick ONE project (`maestroProjectDirs`): only Maestro projects, never looking above the
//     git checkout, so nothing is written into a project the session is not in.
//
// `fs`/`path` only, so it rides the `maestro-session` bundle.

import fs from "node:fs";
import path from "node:path";

import { readWorktreePointer, sessionPathsFor, sessionsRoot, SESSION_WORKTREE_NAME } from "./session-paths.js";
import { gitdirOf, realPathOrResolved } from "./runtime-helpers.js";
import { mainCheckoutRoot } from "./worktree.js";

function ancestorsOf(dir: string): string[] {
  const out: string[] = [];
  let cur = path.resolve(dir);
  for (;;) {
    out.push(cur);
    const parent = path.dirname(cur);
    if (parent === cur) return out;
    cur = parent;
  }
}

/**
 * Every directory that could be the project root for these starting folders, nearest first: each
 * folder and its ancestors (as given, then through symlinks), each followed by the main checkout
 * when it is a linked worktree. Blank and missing entries are skipped.
 */
export function projectRootCandidates(dirs: ReadonlyArray<string | null | undefined>): string[] {
  const out = new Set<string>();
  for (const dir of dirs) {
    if (typeof dir !== "string" || !dir) continue;
    for (const start of [path.resolve(dir), realPathOrResolved(dir)]) {
      for (const ancestor of ancestorsOf(start)) {
        out.add(ancestor);
        out.add(mainCheckoutRoot(ancestor));
      }
    }
  }
  return [...out];
}

/** Does any candidate hold a `.claude/maestro.json`? */
export function hasMaestroProject(candidates: readonly string[]): boolean {
  return candidates.some((c) => fs.existsSync(path.join(c, ".claude", "maestro.json")));
}

/** The nearest folder at or above `dir` that is a git checkout root (`.git` file or folder), or null. */
export function checkoutRootOf(dir: string): string | null {
  return ancestorsOf(dir).find((a) => fs.existsSync(path.join(a, ".git"))) ?? null;
}

/**
 * The project a folder belongs to, never looking above its git checkout: the nearest folder at or
 * above `dir` holding `.claude/maestro.json`, else the checkout root, else null.
 */
export function enclosingProjectRoot(dir: string): string | null {
  for (const ancestor of ancestorsOf(dir)) {
    if (fs.existsSync(path.join(ancestor, ".claude", "maestro.json"))) return ancestor;
    if (fs.existsSync(path.join(ancestor, ".git"))) return ancestor;
  }
  return null;
}

/**
 * `289`: the MAIN checkout's `.claude/maestro.json`, parsed, for a gate whose project `root` may be a task
 * worktree. A worktree's copy is writable by the worker it gates, so a key with no recorded value is read
 * from main, never from the worktree. A recorded value still wins: callers consult it first. `null` when
 * main's file is missing or unparseable (each caller keeps its own default for that).
 *
 * The worktree's `.git` file is the worker's to write, so the main checkout it names is trusted only when it
 * lies outside the worktree and its admin folder's `gitdir` points back at this worktree. A linked worktree
 * whose main cannot be confirmed gives `null`, never the worktree's own file.
 */
export function mainCheckoutConfig(root: string): Record<string, unknown> | null {
  const main = trustedMainCheckout(root);
  if (main === null) return null;
  try {
    const parsed: unknown = JSON.parse(fs.readFileSync(path.join(main, ".claude", "maestro.json"), "utf8"));
    return parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

/**
 * `289`: `root` when it is a main checkout, its main checkout when it is a Maestro worktree, else null.
 *
 * Nothing inside a worktree is trusted to say where main is: the worker writes its `.git` file and can make any
 * folder it points to. Main comes from Maestro's fixed layout instead: a folder named `<repo>-task-<N>` or
 * `<repo>-freeform-<id>` has main at `<its parent>/<repo>`. That main counts only when its `.git` is a real
 * folder of its own (no `commondir`), its `worktrees/<name>` is a real folder (not a link), the worktree's `.git`
 * file names exactly that admin folder, and the admin folder's `commondir` leads back to main's `.git`.
 */
function trustedMainCheckout(root: string): string | null {
  const realRoot = realPathOrResolved(root);
  let st: fs.Stats;
  try {
    st = fs.lstatSync(path.join(realRoot, ".git"));
  } catch {
    // No `.git` at all. A worktree whose worker moved its `.git` file away looks exactly like this, so
    // nothing proves the folder is a main checkout: fail closed (each caller keeps its own default).
    return null;
  }
  const main = layoutMainOf(realRoot);
  if (st.isDirectory()) {
    // A main checkout, unless it is a linked git folder or sits where a worktree of a real main sits.
    if (fs.existsSync(path.join(realRoot, ".git", "commondir"))) return null;
    return main !== null && isOwnGitFolder(path.join(main, ".git")) ? null : realRoot;
  }
  if (!st.isFile() || main === null) return null;
  const common = path.join(main, ".git");
  if (!isOwnGitFolder(common)) return null;
  const named = gitdirOf(realRoot);
  if (named === null) return null;
  const admin = path.join(common, "worktrees", path.basename(named));
  try {
    if (!fs.lstatSync(admin).isDirectory()) return null;
    if (realPathOrResolved(named) !== realPathOrResolved(admin)) return null;
    const commondir = fs.readFileSync(path.join(admin, "commondir"), "utf8").trim();
    if (!commondir || realPathOrResolved(path.resolve(admin, commondir)) !== realPathOrResolved(common)) return null;
  } catch {
    return null;
  }
  return main;
}

/** `<parent>/<repo>` for a folder named `<repo>-task-<N>` or `<repo>-freeform-<id>` (Maestro's layout), else null. */
function layoutMainOf(realRoot: string): string | null {
  const m = /^(.+)-(?:task-\d+|freeform-[a-z0-9]{1,8})$/.exec(path.basename(realRoot));
  return m ? path.join(path.dirname(realRoot), m[1]!) : null;
}

/** A real `.git` folder (not a link) that is its own common folder (no `commondir`). */
function isOwnGitFolder(gitDir: string): boolean {
  try {
    return fs.lstatSync(gitDir).isDirectory() && !fs.existsSync(path.join(gitDir, "commondir"));
  } catch {
    return false;
  }
}

/** Is `<claudeDir>/maestro.json` a file? */
export function hasMaestroConfig(claudeDir: string): boolean {
  try {
    return fs.statSync(path.join(claudeDir, "maestro.json")).isFile();
  } catch {
    return false;
  }
}

/**
 * The Maestro projects a hook may write into for this payload, preferred first: the one enclosing
 * `cwd`, its main checkout when it is a linked worktree, and `projectDirEnv` (`CLAUDE_PROJECT_DIR`).
 */
export function maestroProjectDirs(cwd: string, projectDirEnv?: string): string[] {
  const above = cwd ? enclosingProjectRoot(cwd) : null;
  const maestroAbove = above && hasMaestroConfig(path.join(above, ".claude")) ? above : null;
  return [maestroAbove, maestroAbove ? mainCheckoutRoot(maestroAbove) : null, projectDirEnv || null].filter(
    (dir): dir is string => dir !== null && hasMaestroConfig(path.join(dir, ".claude"))
  );
}

/**
 * The ONE Maestro project a writing hook acts on (`202`): the first of `maestroProjectDirs`, or null
 * when none holds a `.claude/maestro.json`. A hook that builds `<cwd>/.claude/...` finds nothing from
 * a subfolder; every hook that writes session state resolves its root through here instead.
 */
export function hookProjectDir(cwd: string, projectDirEnv?: string): string | null {
  return maestroProjectDirs(cwd, projectDirEnv)[0] ?? null;
}

/** One `session.json` found for a session, and the checkout whose `.claude/` holds it. */
export interface LocatedSession {
  root: string;
  statePath: string;
  state: Record<string, unknown>;
}

export interface SessionLookup {
  sessions: LocatedSession[];
  /** Files that exist but cannot be read as session state, and worktree pointers that lead nowhere. */
  unreadable: string[];
}

function isMissing(err: unknown): boolean {
  const code = (err as NodeJS.ErrnoException | null)?.code;
  return code === "ENOENT" || code === "ENOTDIR";
}

/**
 * Every distinct `session.json` session `sessionId` has under the candidates, following worktree
 * pointers. "No file" and "a file that cannot be read" are different answers: the second is listed
 * in `unreadable`, so a gate can tell "not in a run" from "cannot tell".
 */
export function locateSessions(candidates: readonly string[], sessionId: unknown): SessionLookup {
  const sessions: LocatedSession[] = [];
  const unreadable: string[] = [];
  const seen = new Set<string>();
  for (const candidate of candidates) {
    const claudeDir = path.join(candidate, ".claude");
    const paths = sessionPathsFor(claudeDir, sessionId);
    if (!paths) continue;
    const pointer = path.join(sessionsRoot(claudeDir), paths.id, SESSION_WORKTREE_NAME);
    if (fs.existsSync(pointer) && !readWorktreePointer(claudeDir, paths.id)) unreadable.push(pointer);

    // Deduplicated by real path, reported as reached: the meeting-directory check must still see a
    // symlinked session directory.
    const statePath = paths.state;
    const real = realPathOrResolved(statePath);
    if (seen.has(real)) continue;
    seen.add(real);
    let state: unknown;
    try {
      state = JSON.parse(fs.readFileSync(statePath, "utf8"));
    } catch (err) {
      if (!isMissing(err)) unreadable.push(statePath);
      continue;
    }
    if (!state || typeof state !== "object" || Array.isArray(state)) {
      unreadable.push(statePath);
      continue;
    }
    // <root>/.claude/maestro_sessions/<id>/session.json
    const root = path.resolve(statePath, "../../../..");
    sessions.push({ root, statePath, state: state as Record<string, unknown> });
  }
  return { sessions, unreadable };
}
