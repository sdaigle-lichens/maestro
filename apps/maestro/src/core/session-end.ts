// The SessionEnd decision (`077`, `159`, `443`), called by both cleanup twins (the node hook and its bash
// script) through `lib/maestro-session.cjs`, and the resume that undoes a final end's marker.
//
// `443`: no end deletes a session's folder any more. The app-start sweep (`sweepStaleSessions`) deletes a
// folder 7 days after its last activity, so the app can still show a closed session's log. A FINAL end
// therefore has to make the kept folder inert itself:
//   - it holds no task claim: the session's claims are released here;
//   - it does not count as live: the `SESSION_ENDED_NAME` marker makes `heartbeatVerdict` answer dead and
//     stops the heartbeat watcher, which can outlive a `/clear` because the claude process does;
//   - it gives its name to no other session: every name owner check goes through `isSessionLive`
//     (claims, `isManagerSessionLive`) or skips ended folders (`laneOwnerStates`);
//   - it ends its run: the `run_id` is dropped from `session.json`, so a later hook under the same id (a
//     resume, or a late `SubagentStop`) mints a fresh one, as it did when the folder was deleted (`036`).
//     Channel files stamped by the ended run then read as "not from this run". A late hook does not reopen
//     the folder: only a SessionStart does (`reopenSessionState`).
// Kept here, not in session-paths.ts, because releasing claims imports claims.ts, which imports
// session-paths.ts.

import fs from "node:fs";
import path from "node:path";

import { releaseSessionClaims } from "./claims.js";
import { inFolder, replaceFileNoFollow } from "./no-follow-fs.js";
import { updateSessionState } from "./session-state.js";
import {
  isResumableEnd,
  LEGACY_SESSION_FILES,
  SESSION_END_LOG_KIND,
  SESSION_ENDED_NAME,
  SESSION_HEARTBEAT_NAME,
  SESSION_STATE_NAME,
  sessionDirsFor,
  sessionPathsFor,
} from "./session-paths.js";
import { tasksDirFor } from "./tasks.js";

/** What `SESSION_ENDED_NAME` holds. Informational: only the file's presence is read. */
export interface SessionEndedMarker {
  ended_at: string;
  reason: string | null;
}

/**
 * The ONE SessionEnd decision. Both kinds append one {@link SESSION_END_LOG_KIND} line to the session's
 * `log.jsonl` (only when its directory exists: nothing is created), so a resumed session can tell which
 * channel deliveries a restart cut off (`restoreInterruptedDeliveries`, `159`) and the app's log view shows
 * the end.
 *
 * A resumable end stops there and returns `[]`. A final end also writes the ended marker into every
 * directory of the session, stamps its heartbeat dead, removes the legacy flat files and releases the
 * session's task claims. Returns the paths written or removed by that second part. Never throws.
 */
export function endSessionState(
  claudeDir: string,
  sessionId: unknown,
  reason: unknown,
  now: Date = new Date()
): string[] {
  const resumable = isResumableEnd(reason);
  const paths = sessionPathsFor(claudeDir, sessionId);
  try {
    if (paths && fs.existsSync(paths.dir)) {
      const entry = {
        ts: now.toISOString(),
        origin: "main_session",
        kind: SESSION_END_LOG_KIND,
        reason,
        log: `session end (${String(reason)}, ${resumable ? "resumable" : "final"})`,
      };
      appendNoFollow(paths.log, JSON.stringify(entry) + "\n");
    }
  } catch {
    // A log line we cannot write is not worth failing the session's exit over.
  }
  if (resumable || !paths) return [];
  return finalEnd(claudeDir, paths.id, typeof reason === "string" ? reason : null, now);
}

/**
 * Append to `file` without following a link at it (`O_NOFOLLOW`) and only when the descriptor is a regular
 * file with one link: the hook runs unsandboxed, in a folder the session can write. Creates the file when
 * absent. Throws on a refusal.
 */
function appendNoFollow(file: string, text: string): void {
  const fd = fs.openSync(
    file,
    fs.constants.O_WRONLY | fs.constants.O_APPEND | fs.constants.O_CREAT | (fs.constants.O_NOFOLLOW ?? 0),
    0o644
  );
  try {
    const st = fs.fstatSync(fd);
    if (!st.isFile() || st.nlink !== 1) throw new Error(`refused: ${file} is not a regular file with one link`);
    fs.writeSync(fd, text);
  } finally {
    fs.closeSync(fd);
  }
}

/** The checkout root a session folder `<root>/.claude/maestro_sessions/<id>` belongs to. */
const checkoutOf = (dir: string): string => path.dirname(path.dirname(path.dirname(dir)));

function finalEnd(claudeDir: string, sessionId: string, reason: string | null, now: Date): string[] {
  const changed: string[] = [];
  const marker: SessionEndedMarker = { ended_at: now.toISOString(), reason };
  for (const dir of sessionDirsFor(claudeDir, sessionId)) {
    // Unsandboxed, in a folder the session can write: no link on the way is followed (`no-follow-fs.ts`). The
    // marker is written by rename, so a link planted at its name is replaced, never written through.
    const root = checkoutOf(dir);
    try {
      if (!fs.lstatSync(dir).isDirectory()) continue;
      const at = path.join(dir, SESSION_ENDED_NAME);
      replaceFileNoFollow(root, at, JSON.stringify(marker) + "\n"); // `451`: never remakes a folder deleted meanwhile
      changed.push(at);
    } catch {
      // A directory we cannot mark (or a link on the way): its heartbeat is stamped dead below all the same.
    }
    try {
      dropRunId(root, path.join(dir, SESSION_STATE_NAME));
    } catch {
      // Unreadable, not JSON, or a link: left alone (a link is never written through).
    }
    try {
      inFolder(root, dir, (at) => {
        const heartbeat = at(SESSION_HEARTBEAT_NAME);
        const st = fs.lstatSync(heartbeat, { throwIfNoEntry: false });
        // Only a regular file with one link; `lutimes` never follows a link swapped in after the check.
        if (st?.isFile() && st.nlink === 1) fs.lutimesSync(heartbeat, 0, 0);
      });
    } catch {
      // Best-effort.
    }
  }
  for (const name of LEGACY_SESSION_FILES) {
    const at = path.join(claudeDir, name);
    try {
      if (!fs.existsSync(at)) continue;
      fs.rmSync(at, { force: true });
      changed.push(at);
    } catch {
      // Best-effort.
    }
  }
  try {
    const tasksDir = tasksDirFor(path.dirname(claudeDir));
    for (const filename of releaseSessionClaims(tasksDir, sessionId)) changed.push(filename);
  } catch {
    // A claim left behind reads as dead: the session is marked ended.
  }
  return changed;
}

/**
 * Rewrite `session.json` at `file` without its `run_id` (`036` freshness after a final end). Every other key
 * stays: the worktree pointer and `active_task` still serve the kept folder's log and title. No link is
 * followed on read or write. Throws on a refusal or a malformed file.
 */
function dropRunId(root: string, file: string): void {
  // `451`: under the session's lock, against a fresh read, no-follow below `root`; each folder end of the session
  // (main and worktree) is visited on its own, so no redirect.
  updateSessionState(
    file,
    (state) => {
      if (!("run_id" in state)) return null;
      const { run_id: _ended, ...rest } = state;
      return rest;
    },
    { root, redirect: false }
  );
}

/**
 * `443`: a session that starts again under the same id (a resume after a final end) is live again: remove
 * its ended markers. Called by the heartbeat hook at SessionStart, before it starts the watcher. Returns the
 * markers removed. Never throws.
 */
export function reopenSessionState(claudeDir: string, sessionId: unknown): string[] {
  const removed: string[] = [];
  for (const dir of sessionDirsFor(claudeDir, sessionId)) {
    const at = path.join(dir, SESSION_ENDED_NAME);
    try {
      if (!fs.lstatSync(at).isFile()) continue;
      fs.rmSync(at, { force: true });
      removed.push(at);
    } catch {
      // Absent: nothing to undo.
    }
  }
  return removed;
}
