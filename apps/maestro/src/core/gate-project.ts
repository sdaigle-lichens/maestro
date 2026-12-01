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

function realOf(dir: string): string {
  try {
    return fs.realpathSync(dir);
  } catch {
    return path.resolve(dir);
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
    for (const start of [path.resolve(dir), realOf(dir)]) {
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
    const real = realOf(statePath);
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
