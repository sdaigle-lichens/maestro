// Retention of session directories (`068`, `443`).
//
// `<project>/.claude/maestro_sessions/<id>/` outlives its session: since `443` no SessionEnd deletes it (a
// final end marks it ended, `session-end.ts`), so the app can show a closed session's log. This module is
// the ONE place a session directory is deleted: the app-start clean-up removes every folder idle for
// `SESSION_SWEEP_IDLE_CAP_MS` (7 days), whether its session ended cleanly, was resumable, or crashed.
// Framework-free: tested against temp projects (test/core/session-sweep.test.ts).
//
// ── How liveness is determined ─────────────────────────────────────────────────────────────────
//
// Claude Code exposes no "is session X still running" query, and a session may belong to ANOTHER
// project's Claude process (or a terminal) that this app cannot see. So the only evidence is on
// disk, and the rule is deliberately one-sided: a directory is deleted ONLY on positive evidence
// that it is abandoned; every other outcome is "live".
//
// A directory is a deletion candidate iff ALL of these hold:
//   1. its name is a valid session id (`isValidSessionId`) and it is a real directory (a symlink
//      is never followed or removed);
//   2. it is not the calling process's own session (`CLAUDE_CODE_SESSION_ID`) — the desktop app can
//      itself be launched from inside a Claude session;
//   3. it is not live: no fresh heartbeat (`heartbeatVerdict`), and, unless it is marked ended, no
//      running heartbeat watcher (`heartbeat.pid` naming a live process);
//   4. its LAST ACTIVITY is older than `SESSION_SWEEP_IDLE_CAP_MS`, where last activity is the
//      newest mtime among the directory itself and every file directly in it (`log.jsonl` is
//      appended on every tool call; `session.json` / `tasks.json` are rewritten on workflow
//      steps; the directory mtime moves when a file is created or removed). A resumed session
//      writes again, so its folder is never older than its last use.
//
// "Cannot tell" = live. Any of these keep the directory: a stat/readdir error, an mtime in the future
// (clock skew), a directory the sweep cannot read.
//
// Only the SESSION DIRECTORIES are swept. The legacy pre-`064` flat files are not touched, and
// neither is `.gitignore` or anything else in `maestro_sessions/`.

import fs from "node:fs";
import path from "node:path";

import { isProcessAlive } from "./runtime-helpers.js";
import { heartbeatVerdict } from "./session-heartbeat.js";
import {
  isSessionEnded,
  isValidSessionId,
  listSessionIds,
  sessionPathsFor,
  sessionDirsFor,
  markSessionSwept,
  pruneSweptMarks,
  SESSION_HEARTBEAT_PID_NAME,
  SESSION_ID_ENV,
  type SessionIdEnv,
} from "./session-paths.js";

/** `443`: a session directory untouched for this long is deleted at app start. See the header. */
export const SESSION_SWEEP_IDLE_CAP_MS = 7 * 24 * 60 * 60 * 1000;

export interface SessionSweepOptions {
  /** Injected clock, for tests. */
  now?: number;
  /** Where the caller's own session id comes from. Defaults to `process.env`. */
  env?: SessionIdEnv;
  idleCapMs?: number;
}

export interface SessionSweepResult {
  /** Directories removed, as `{ projectRoot, sessionId }`. */
  removed: Array<{ projectRoot: string; sessionId: string }>;
  /** Count of removed directories — what the UI reports. */
  count: number;
}

/** Newest mtime (ms) of the directory and its direct children, or `null` when it cannot be read. */
function lastActivityMs(dir: string): number | null {
  try {
    let newest = fs.statSync(dir).mtimeMs;
    for (const name of fs.readdirSync(dir)) {
      try {
        newest = Math.max(newest, fs.lstatSync(path.join(dir, name)).mtimeMs);
      } catch {
        return null; // a child we cannot stat: cannot tell
      }
    }
    return newest;
  } catch {
    return null;
  }
}

/** Rule 3: a fresh heartbeat, or a running watcher for a session not marked ended. */
function looksLive(dir: string, now: number): boolean {
  if (heartbeatVerdict(dir, now) === true) return true;
  if (isSessionEnded(dir)) return false;
  try {
    const pid = Number.parseInt(fs.readFileSync(path.join(dir, SESSION_HEARTBEAT_PID_NAME), "utf8").trim(), 10);
    return isProcessAlive(pid);
  } catch {
    return false;
  }
}

/** True iff the directory may be deleted. Anything doubtful returns false. */
function isAbandoned(dir: string, now: number, idleCapMs: number): boolean {
  let st: fs.Stats;
  try {
    st = fs.lstatSync(dir);
  } catch {
    return false;
  }
  if (!st.isDirectory() || st.isSymbolicLink()) return false;
  if (looksLive(dir, now)) return false;
  const last = lastActivityMs(dir);
  if (last === null) return false;
  const idle = now - last;
  return idle > idleCapMs; // negative (future mtime) is never > cap
}

/**
 * Remove abandoned session directories from every project in `projectRoots`. Never throws: a
 * failure on one directory or project leaves it in place and moves on.
 */
export function sweepStaleSessions(projectRoots: string[], options: SessionSweepOptions = {}): SessionSweepResult {
  const now = options.now ?? Date.now();
  const idleCapMs = options.idleCapMs ?? SESSION_SWEEP_IDLE_CAP_MS;
  const ownId = (options.env ?? (process.env as SessionIdEnv))?.[SESSION_ID_ENV];
  const removed: SessionSweepResult["removed"] = [];

  for (const projectRoot of [...new Set(projectRoots)]) {
    const claudeDir = path.join(projectRoot, ".claude");
    for (const sessionId of listSessionIds(claudeDir)) {
      if (!isValidSessionId(sessionId) || sessionId === ownId) continue;
      const paths = sessionPathsFor(claudeDir, sessionId);
      if (!paths || !isAbandoned(paths.dir, now, idleCapMs)) continue;
      try {
        // `451`: marked first, in every checkout whose folder is deleted (main's and a worktree's), so a hook firing late
        // in any of them never brings the folder back: `ensureSessionPaths` checks the mark again after its own plain
        // mkdir and removes what it made. A mark that can't be made keeps the session's folders.
        const dirs = sessionDirsFor(claudeDir, sessionId);
        for (const d of dirs) markSessionSwept(path.dirname(path.dirname(d)), sessionId);
        for (const d of dirs) fs.rmSync(d, { recursive: true, force: true });
        removed.push({ projectRoot, sessionId });
      } catch {
        // Cannot delete: it stays, and the next sweep tries again.
      }
    }
  }
  for (const projectRoot of new Set(projectRoots))
    pruneSweptMarks(path.join(projectRoot, ".claude"), now, SWEPT_MARK_KEEP_MS);
  return { removed, count: removed.length };
}

/** `451`: how long a sweep mark is kept; a hook firing later than this belongs to a session long gone. */
export const SWEPT_MARK_KEEP_MS = 30 * 24 * 60 * 60 * 1000;
