// Which Claude Code session am I, and where does that session's ephemeral state live (`064`).
//
// Every piece of Maestro's ephemeral state used to be ONE fixed file per project
// (`maestro_session.log.jsonl`, `maestro_session.json`, `maestro_session_tasks.json`), so two
// Claude Code sessions running against the same project corrupted each other silently: interleaved
// logs, one session's `SessionEnd` deleting the other's, an active workflow overwritten so the next
// `SubagentStart` injected the WRONG workflow's skills, one `run_id` shared by two runs, and
// `resumeTarget` able to resume a foreign session's `agent_id`. Each session now gets its own
// directory holding all three:
//
//   <project>/.claude/maestro_sessions/
//     .gitignore            ← "*", written when the directory is first created
//     <session_id>/
//       log.jsonl           ← was maestro_session.log.jsonl
//       session.json        ← was maestro_session.json   { workflow, generated_instances, run_id }
//       tasks.json          ← was maestro_session_tasks.json
//
// A directory per session rather than `<session_id>.jsonl`: all three files move together, and the
// log alone would have left the other two defects standing.
//
// ── Resolving "which session am I" is one concern with two sources ──────────────────────────────
//
// 1. `payload.session_id`, when the caller is a hook with a stdin payload. **A subagent's hook
//    payload carries the MAIN session's `session_id`** — verified by probing `PreToolUse` (main),
//    `SubagentStart`, the subagent's own `PreToolUse` and `SubagentStop`: all four identical. One
//    workflow run is therefore one directory, and a subagent's tool calls land in it.
// 2. `CLAUDE_CODE_SESSION_ID`, for the scripts that run with no stdin at all (the two `!`command``
//    gate scripts, and the CLIs the orchestrator invokes by path). Verified set at every one of
//    those four probe points and EQUAL to the payload's `session_id` every time, so the fallback
//    agrees with the authoritative source rather than merely being available.
// 3. Neither → `null`, and every caller degrades safely on its own terms (silent no-op, today's
//    empty answer, or the full-injection safe direction).
//
// Deliberately NOT keyed on `CLAUDE_CODE_CHILD_SESSION`: that is set in the main session too, so it
// separates nothing.
//
// ── An id is VALIDATED, never sanitised ────────────────────────────────────────────────────────
//
// Accept `^[A-Za-z0-9_-]{1,128}$` and treat anything else as "no session". Sanitising a bad id into
// a legal one could collide with a real session's directory, which is worse than not writing — and
// the pattern excludes `.`, `/` and `\` outright, so `..`, a path separator, an absolute path and
// the empty string are all rejected before any path is built.

import fs from "node:fs";
import path from "node:path";

import type { WorktreePointer } from "./worktree.js";
import { errCode, inFolder, mkdirNoFollow, removeNoFollow } from "./no-follow-fs.js";

/** The directory under `.claude/` holding one subdirectory per session. */
export const SESSIONS_DIR_NAME = "maestro_sessions";

export const SESSION_LOG_NAME = "log.jsonl";
export const SESSION_STATE_NAME = "session.json";
export const SESSION_TASKS_NAME = "tasks.json";
/**
 * `074`: written into the MAIN checkout's session directory when the session is given a git
 * worktree. Everything else of the session (log, session.json, tasks.json) then lives in the
 * worktree's own `.claude/maestro_sessions/<id>/`, and every path built here follows this pointer.
 */
export const SESSION_WORKTREE_NAME = "worktree.json";
/**
 * `141`: touched every minute by the session heartbeat (`session-heartbeat.ts`) while the session's
 * Claude Code process is alive, and set to mtime 0 when it is gone. Its mtime is what `isSessionLive`
 * reads when it exists. Not in {@link SessionPaths} on purpose: build it with `path.join(dir, …)`.
 */
export const SESSION_HEARTBEAT_NAME = "heartbeat";
/** `141`: the pid of the one heartbeat process that owns this session; a newer one overwrites it. */
export const SESSION_HEARTBEAT_PID_NAME = "heartbeat.pid";
/** `406`: which claude process of a Docker worker ran the session-start hook (`worker-hook-proof.ts`). */
export const SESSION_START_MARK_NAME = "start-mark.json";
/**
 * `443`: written into every directory of a session by a FINAL SessionEnd (`endSessionState` in
 * `session-end.ts`), which keeps the folder for 7 days instead of deleting it. While it exists the session is
 * ended: `heartbeatVerdict` answers dead, the heartbeat watcher stops, and the session counts as no claim's,
 * lane's or name's live owner. The heartbeat hook removes it when the same session starts again (a resume).
 */
export const SESSION_ENDED_NAME = "ended.json";

/** The environment variable the no-stdin callers resolve from. */
export const SESSION_ID_ENV = "CLAUDE_CODE_SESSION_ID";

/**
 * The three flat files this replaced. Still deleted by `SessionEnd` and by uninstall, because a
 * project that ran a pre-`064` runtime has them sitting in `.claude/` with nothing else to remove
 * them.
 */
export const LEGACY_SESSION_FILES = [
  "maestro_session.json",
  "maestro_session.log.jsonl",
  "maestro_session_tasks.json",
] as const;

const SESSION_ID_RE = /^[A-Za-z0-9_-]{1,128}$/;

/** A payload shape carrying a session id — every hook's stdin payload, and nothing else. */
export interface SessionIdSource {
  session_id?: unknown;
}

/** Environment shape, so a caller (and a test) can hand in something other than `process.env`. */
export interface SessionIdEnv {
  CLAUDE_CODE_SESSION_ID?: string | undefined;
}

/** All four files a session directory can hold, plus the directory itself. Pure path shapes. */
export interface SessionPaths {
  id: string;
  /** `<claudeDir>/maestro_sessions/<id>` */
  dir: string;
  /** `<claudeDir>/maestro_sessions/<id>/log.jsonl` */
  log: string;
  /** `<claudeDir>/maestro_sessions/<id>/session.json` */
  state: string;
  /** `<claudeDir>/maestro_sessions/<id>/tasks.json` */
  tasks: string;
}

/** Validated, never sanitised — see the header. */
export function isValidSessionId(id: unknown): id is string {
  return typeof id === "string" && SESSION_ID_RE.test(id);
}

/**
 * The session id for this caller: the payload's `session_id`, else `CLAUDE_CODE_SESSION_ID`, else
 * `null`. An id that fails validation from EITHER source is `null` rather than falling through to
 * the other — a caller handed a malformed payload id should not silently write into whatever the
 * environment happens to say.
 */
export function resolveSessionId(
  payload?: SessionIdSource | null,
  env: SessionIdEnv = process.env as SessionIdEnv
): string | null {
  if (payload && typeof payload === "object" && payload.session_id !== undefined && payload.session_id !== null) {
    return isValidSessionId(payload.session_id) ? payload.session_id : null;
  }
  const fromEnv = env?.[SESSION_ID_ENV];
  return isValidSessionId(fromEnv) ? fromEnv : null;
}

/** `<claudeDir>/maestro_sessions` — the parent of every session directory. */
export function sessionsRoot(claudeDir: string): string {
  return path.join(claudeDir, SESSIONS_DIR_NAME);
}

/**
 * `074`: the pointer a session was given when it moved into a worktree, or `null` when it has none,
 * it is unreadable, or the worktree it names no longer exists (a deleted worktree must not strand
 * the session's state behind a dangling pointer — it falls back to `claudeDir`).
 */
export function readWorktreePointer(claudeDir: string, id: unknown): WorktreePointer | null {
  if (!claudeDir || !isValidSessionId(id)) return null;
  try {
    const raw: unknown = JSON.parse(
      fs.readFileSync(path.join(sessionsRoot(claudeDir), id, SESSION_WORKTREE_NAME), "utf8")
    );
    const p = raw as WorktreePointer;
    if (!p || typeof p.path !== "string" || !path.isAbsolute(p.path)) return null;
    if (!fs.statSync(p.path).isDirectory()) return null;
    return p;
  } catch {
    return null;
  }
}

/** The `.claude` directory that actually holds session `id`'s state: its worktree's, else `claudeDir`. */
function effectiveClaudeDir(claudeDir: string, id: string): string {
  const pointer = readWorktreePointer(claudeDir, id);
  return pointer ? path.join(pointer.path, ".claude") : claudeDir;
}

/**
 * The path shapes for `id`, or `null` when `id` is not a valid session id. Creates nothing. Reads
 * at most one small pointer file (`074`): a session that moved into a worktree resolves into the
 * worktree's `.claude/maestro_sessions/<id>/`, so every hook and CLI follows it with no change.
 */
export function sessionPathsFor(claudeDir: string, id: unknown): SessionPaths | null {
  if (!claudeDir || !isValidSessionId(id)) return null;
  const dir = path.join(sessionsRoot(effectiveClaudeDir(claudeDir, id)), id);
  return {
    id,
    dir,
    log: path.join(dir, SESSION_LOG_NAME),
    state: path.join(dir, SESSION_STATE_NAME),
    tasks: path.join(dir, SESSION_TASKS_NAME),
  };
}

/**
 * READ path: resolve the calling session's paths without creating anything on disk. `null` when no
 * id resolves — every reader degrades to its own "nothing to read" answer rather than guessing.
 */
export function resolveSessionPaths(
  claudeDir: string,
  payload?: SessionIdSource | null,
  env?: SessionIdEnv
): SessionPaths | null {
  return sessionPathsFor(claudeDir, resolveSessionId(payload, env));
}

/**
 * The `.gitignore` that makes this work on a project installed BEFORE `064`.
 *
 * `GITIGNORE_ENTRIES` in install.ts is only ever appended at install time, so every existing
 * project would leak `maestro_sessions/` into git until someone re-installed. A `.gitignore`
 * containing `*` written by the code that creates the directory ignores the directory's contents
 * AND itself, needs no re-install, and works everywhere. The manifest entry exists too, for new
 * installs — belt and braces in the other direction.
 */
export function ensureSessionsRoot(claudeDir: string): string {
  const root = sessionsRoot(claudeDir);
  fs.mkdirSync(root, { recursive: true });
  const ignore = path.join(root, ".gitignore");
  if (!fs.existsSync(ignore)) fs.writeFileSync(ignore, "*\n");
  return root;
}

/**
 * `451`: the folder under the sessions root holding one empty mark per session the app's sweep deleted
 * (`session-sweep.ts`). A dot name, so no session id can be it and `listSessionIds` never lists it.
 */
export const SESSION_SWEPT_DIR_NAME = ".swept";

function sweptDir(claudeDir: string): string {
  return path.join(sessionsRoot(claudeDir), SESSION_SWEPT_DIR_NAME);
}

/**
 * `451`: true when the app's sweep deleted this session's folder and nothing has revived it since. Fails closed:
 * any entry at the mark's name (a file, a link, a folder) counts as a mark, and so does anything but a real folder
 * at the marks folder's name, or an error other than "not there". The marks folder is read no-follow, with the
 * sessions root as the root (`no-follow-fs.ts`).
 */
export function isSessionSwept(claudeDir: string, id: unknown): boolean {
  if (!isValidSessionId(id)) return false;
  const dir = sweptDir(claudeDir);
  try {
    if (!fs.lstatSync(dir).isDirectory()) return true;
    return inFolder(
      sessionsRoot(claudeDir),
      dir,
      (at) => fs.lstatSync(at(id), { throwIfNoEntry: false }) !== undefined
    );
  } catch (err) {
    return errCode(err) !== "ENOENT";
  }
}

/** `451`: the marks folder as a real folder: an entry of another kind planted at its name is removed (no-follow) first. */
function ensureSweptDir(claudeDir: string): string {
  const root = sessionsRoot(claudeDir);
  const dir = sweptDir(claudeDir);
  const st = fs.lstatSync(dir, { throwIfNoEntry: false });
  if (st && !st.isDirectory()) removeNoFollow(root, dir);
  mkdirNoFollow(root, dir);
  return dir;
}

/**
 * `451`: record that the sweep deleted `id`'s folder, so a hook firing late does not bring it back
 * (`ensureSessionPaths`). No-follow throughout: a link or file planted as the marks folder is removed and the
 * folder made again (so a planted entry never stops the sweep), and any entry already at the mark's name is kept
 * as the mark. Throws only when the mark can't be made; the sweep then keeps that session's folder.
 */
export function markSessionSwept(claudeDir: string, id: string): void {
  if (!isValidSessionId(id)) return;
  const dir = ensureSweptDir(claudeDir);
  inFolder(sessionsRoot(claudeDir), dir, (at, recheck) => {
    if (fs.lstatSync(at(id), { throwIfNoEntry: false })) return;
    recheck();
    try {
      fs.closeSync(
        fs.openSync(
          at(id),
          fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL | (fs.constants.O_NOFOLLOW ?? 0),
          0o644
        )
      );
    } catch (err) {
      if (errCode(err) !== "EEXIST") throw err;
    }
  });
}

/**
 * `451`: drop a sweep mark (the session is live again), whatever kind of entry it is, no-follow; a non-folder planted
 * as the marks folder (which can hold no mark) is removed too. Best-effort: a mark that stays only keeps late hooks
 * out.
 */
function clearSessionSwept(claudeDir: string, id: string): void {
  const root = sessionsRoot(claudeDir);
  const dir = sweptDir(claudeDir);
  try {
    const st = fs.lstatSync(dir, { throwIfNoEntry: false });
    if (!st) return;
    removeNoFollow(root, st.isDirectory() ? path.join(dir, id) : dir);
  } catch {
    // kept
  }
}

/** `451`: the marks older than `keepMs`, of any kind, are removed (no-follow). Never throws. */
export function pruneSweptMarks(claudeDir: string, now: number, keepMs: number): void {
  const root = sessionsRoot(claudeDir);
  const dir = sweptDir(claudeDir);
  try {
    if (!fs.lstatSync(dir).isDirectory()) return;
    const old = inFolder(root, dir, (at) =>
      fs.readdirSync(at(".")).filter((name) => {
        const st = fs.lstatSync(at(name), { throwIfNoEntry: false });
        return !!st && now - st.mtimeMs > keepMs;
      })
    );
    for (const name of old) {
      try {
        removeNoFollow(root, path.join(dir, name));
      } catch {
        // kept; the next sweep tries again
      }
    }
  } catch {
    // no marks folder, or one that can't be read: nothing pruned
  }
}

let beforeSessionFolderMake: ((dir: string) => void) | null = null;
/** Tests only: run `hook` in `ensureSessionPaths` between the mark check and the folder's mkdir (the sweep race). */
export function setBeforeSessionFolderMakeForTests(hook: ((dir: string) => void) | null): void {
  beforeSessionFolderMake = hook;
}

export interface EnsureSessionOptions {
  /**
   * `451`: true for the session's own explicit acts (its SessionStart hooks, a `/maestro` entrance, the Step 2,
   * claim and meeting commands): they make the folder even for a session the sweep deleted, and clear its mark.
   * A live session that was swept (idle 7 days, then resumed) is live again. Every other caller (a hook that can
   * fire late) gets `null` for a swept session and makes nothing.
   */
  revive?: boolean;
}

/**
 * WRITE path: resolve the calling session's paths and create the directory (and the sessions root's
 * `.gitignore`) if absent. `null` when no id resolves — nothing is created on disk in that case,
 * which is what makes "reject a bad id" cost nothing. `451`: also `null`, with nothing created, for a session
 * the app's sweep deleted, unless `revive` says this is the session's own explicit act. A session whose folder
 * was never made (its start hooks did not run) still gets it on its first write.
 */
export function ensureSessionPaths(
  claudeDir: string,
  payload?: SessionIdSource | null,
  env?: SessionIdEnv,
  opts: EnsureSessionOptions = {}
): SessionPaths | null {
  const paths = resolveSessionPaths(claudeDir, payload, env);
  if (!paths) return null;
  const effective = path.dirname(path.dirname(paths.dir)); // the effective `.claude` (`074`)
  const roots = [...new Set([claudeDir, effective])];
  const swept = () => roots.some((root) => isSessionSwept(root, paths.id));
  if (swept()) {
    if (!opts.revive) return null;
    for (const root of roots) clearSessionSwept(root, paths.id);
  }
  ensureSessionsRoot(effective);
  if (beforeSessionFolderMake) beforeSessionFolderMake(paths.dir);
  // A plain mkdir under the sessions root, never a recursive one through a folder the sweep may be removing.
  let made = false;
  try {
    fs.mkdirSync(paths.dir);
    made = true;
  } catch (err) {
    if (errCode(err) !== "EEXIST") throw err;
  }
  // `451`: the sweep marks before it deletes, so a mark written after the check above is seen here: the folder this
  // call made is removed again (rmdir: only when empty, never through a link) and the late write fails.
  if (!opts.revive && swept()) {
    if (made) {
      try {
        fs.rmdirSync(paths.dir);
      } catch {
        // something was written into it meanwhile: left as it is
      }
    }
    return null;
  }
  return paths;
}

/** Every session id with a directory under `maestro_sessions/`, sorted. `[]` when there are none. */
export function listSessionIds(claudeDir: string): string[] {
  let names: fs.Dirent[];
  try {
    names = fs.readdirSync(sessionsRoot(claudeDir), { withFileTypes: true });
  } catch {
    return [];
  }
  return names
    .filter((d) => d.isDirectory() && isValidSessionId(d.name))
    .map((d) => d.name)
    .sort();
}

/**
 * `SessionEnd`'s removal: ONLY the ending session's own directory, plus the three legacy flat files
 * a pre-`064` runtime may have left behind. A sibling session's directory is never touched — that
 * is the whole point of the split. With no id resolving, nothing is removed at all: a `SessionEnd`
 * that cannot say which session it is has no business deleting anyone's state.
 *
 * Returns the paths it actually removed, for the callers that report.
 */
export function removeSessionState(claudeDir: string, sessionId: unknown): string[] {
  const paths = sessionPathsFor(claudeDir, sessionId);
  if (!paths) return [];
  const removed: string[] = [];
  for (const target of [
    ...sessionDirsFor(claudeDir, sessionId),
    ...LEGACY_SESSION_FILES.map((f) => path.join(claudeDir, f)),
  ]) {
    try {
      if (!fs.existsSync(target)) continue;
      fs.rmSync(target, { recursive: true, force: true });
      removed.push(target);
    } catch {
      // A session file we cannot delete is not worth failing the session's exit over.
    }
  }
  return removed;
}

/**
 * Every directory holding session `id`'s state (`074`): the one its paths resolve to, plus the
 * main checkout's own directory (which carries the worktree pointer) when the two differ — whether
 * the caller passed the main checkout's `.claude` (follow the pointer) or the worktree's (read the
 * `main_root` its `session.json` recorded). The WORKTREE ITSELF is never in this list: it and its
 * branch are deliberately left for the user to merge.
 */
export function sessionDirsFor(claudeDir: string, sessionId: unknown): string[] {
  const paths = sessionPathsFor(claudeDir, sessionId);
  if (!paths || !isValidSessionId(sessionId)) return [];
  const dirs = [paths.dir];
  const own = path.join(sessionsRoot(claudeDir), sessionId);
  if (own !== paths.dir) dirs.push(own);
  else {
    try {
      const state: unknown = JSON.parse(fs.readFileSync(paths.state, "utf8"));
      const wt = (state as { worktree?: { main_root?: unknown } } | null)?.worktree;
      if (wt && typeof wt.main_root === "string" && path.isAbsolute(wt.main_root)) {
        const mainDir = path.join(sessionsRoot(path.join(wt.main_root, ".claude")), sessionId);
        if (mainDir !== paths.dir) dirs.push(mainDir);
      }
    } catch {
      // No state, or none that names a main checkout: this session never had a worktree.
    }
  }
  return dirs;
}

/**
 * The SessionEnd `reason` values after which the SAME session id can come back (`077`), so its
 * directory — session.json, log.jsonl, tasks.json, and with them the task claim's liveness — must
 * survive. Observed against the real hook payload; see `.claude/skills/maestro-architecture/sub-concepts/session-end-reasons.md`:
 *
 *   - `prompt_input_exit` — `/exit` in an interactive session (resumable with `claude --resume`)
 *   - `other`             — `claude -p` finishing, and a SIGTERM/SIGINT kill (both resumable)
 *   - `resume`            — `/resume` switching away to another session (documented value)
 *
 * Everything else — `clear` (the id is abandoned), `logout`, `bypass_permissions_disabled`, a value
 * we have never seen, and a payload with no reason at all (an older Claude Code) — is a FINAL end:
 * `443` keeps the folder for 7 days too, but marks it ended (`SESSION_ENDED_NAME`) and releases the
 * session's task claims. An allow-list rather than a deny-list on purpose: an unrecognised reason is
 * treated as an end that cannot come back. The app-start sweep (`sweepStaleSessions`) deletes either
 * kind of folder 7 days after its last activity.
 */
export const RESUMABLE_END_REASONS: readonly string[] = ["prompt_input_exit", "other", "resume"];

/** True only for a string in {@link RESUMABLE_END_REASONS}. Anything else, including non-strings, is final. */
export function isResumableEnd(reason: unknown): boolean {
  return typeof reason === "string" && RESUMABLE_END_REASONS.includes(reason);
}

/** `443`: whether `dir` (a session directory) holds the {@link SESSION_ENDED_NAME} marker of a final end. */
export function isSessionEnded(dir: string): boolean {
  try {
    return fs.lstatSync(path.join(dir, SESSION_ENDED_NAME)).isFile();
  } catch {
    return false;
  }
}

/** The `log.jsonl` entry kind a resumable SessionEnd appends (`159`). */
export const SESSION_END_LOG_KIND = "session_end";
