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
 * WRITE path: resolve the calling session's paths and create the directory (and the sessions root's
 * `.gitignore`) if absent. `null` when no id resolves — nothing is created on disk in that case,
 * which is what makes "reject a bad id" cost nothing.
 */
export function ensureSessionPaths(
  claudeDir: string,
  payload?: SessionIdSource | null,
  env?: SessionIdEnv
): SessionPaths | null {
  const paths = resolveSessionPaths(claudeDir, payload, env);
  if (!paths) return null;
  ensureSessionsRoot(path.dirname(path.dirname(paths.dir))); // the effective `.claude` (`074`)
  fs.mkdirSync(paths.dir, { recursive: true });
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
 * we have never seen, and a payload with no reason at all (an older Claude Code) — is a FINAL end
 * and keeps the pre-`077` behaviour: remove. An allow-list rather than a deny-list on purpose: an
 * unrecognised reason must never silently start leaking directories, and `sweepSessions` reaps
 * what a resumable end leaves behind if the session never returns.
 */
export const RESUMABLE_END_REASONS: readonly string[] = ["prompt_input_exit", "other", "resume"];

/** True only for a string in {@link RESUMABLE_END_REASONS}. Anything else, including non-strings, is final. */
export function isResumableEnd(reason: unknown): boolean {
  return typeof reason === "string" && RESUMABLE_END_REASONS.includes(reason);
}

/**
 * The ONE SessionEnd decision, called by both the node hook and its bash twin: a resumable end
 * keeps everything (returns `[]`), a final end is {@link removeSessionState}. Returns the paths
 * actually removed.
 *
 * `159`: a resumable end also appends one {@link SESSION_END_LOG_KIND} line to the session's
 * `log.jsonl` (only when its directory exists — nothing is created), so a resumed session can tell
 * which channel deliveries went to a run the restart cut off (`restoreInterruptedDeliveries`).
 */
export function endSessionState(
  claudeDir: string,
  sessionId: unknown,
  reason: unknown,
  now: Date = new Date()
): string[] {
  if (isResumableEnd(reason)) {
    const paths = sessionPathsFor(claudeDir, sessionId);
    try {
      if (paths && fs.existsSync(paths.dir)) {
        const entry = {
          ts: now.toISOString(),
          origin: "main_session",
          kind: SESSION_END_LOG_KIND,
          reason,
          log: `session end (${String(reason)}, resumable)`,
        };
        fs.appendFileSync(paths.log, JSON.stringify(entry) + "\n");
      }
    } catch {
      // A log line we cannot write is not worth failing the session's exit over.
    }
    return [];
  }
  return removeSessionState(claudeDir, sessionId);
}

/** The `log.jsonl` entry kind a resumable SessionEnd appends (`159`). */
export const SESSION_END_LOG_KIND = "session_end";
