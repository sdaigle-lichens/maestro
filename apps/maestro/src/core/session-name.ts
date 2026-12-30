// A deterministic name for every Maestro session (`113`), applied as the session title by hooks.
//
// Manager and worker sessions find each other by NAME (ListAgents / SendMessage), and the epic and
// task claims record those names. An auto-generated name changes when a session is stopped and
// restarted, so a recorded name went stale and the user had to redirect messages by hand. The name
// is now derived from the session id, which `claude --resume` keeps:
//
//   worker   maestro-<id8>        (the first /maestro entrance)
//   manager  maestro-mgr-<id8>    (the first /maestro-manager entrance)
//
// `id8` is the first eight characters of the session id. No epic slug: it is not known at entry,
// and renaming later would re-stale every name already recorded.
//
// Where it is kept and who applies it:
//
//   - `noteEntrance` records the name in the session's own session.json. The FIRST entrance wins and
//     is never overwritten, so a session that ran /maestro and then /maestro-manager keeps one name.
//   - `titleFor` is what the hooks emit as `hookSpecificOutput.sessionTitle` (same effect as
//     /rename). Only SessionStart and UserPromptSubmit outputs accept that field, so the
//     UserPromptExpansion and PreToolUse(Skill) entrances only record; the next UserPromptSubmit
//     applies it once, and every SessionStart re-applies it. When a final SessionEnd swept the
//     session directory, SessionStart re-derives the name from the claim (keyed by session id) or the
//     epic (`maestro[-mgr]-<id8>` as manager or worker) that recorded it.
//   - A custom title the user set (`--name`, `/rename`) arrives as the payload's `session_title`. It
//     is respected: recorded as the name instead, replacing whatever was stored, and never
//     overwritten by a hook. A title that is one of this session's own generated names (either
//     role's) is not the user's, so it never replaces a stored name.
//   - `storedName` is what the epic and claim CLIs record in preference to a passed-in name, except
//     that an explicit `set-manager` / `create --manager` name wins over a merely generated one.
//   - `sessionProjectDir` picks the checkout whose record a hook updates: the session's cwd can be a
//     subfolder or another checkout, while the record sits where the session was named.
//
// No session id, an invalid one, or no `.claude/maestro.json` means nothing happens at all: the
// hooks fire in every project the plugin is enabled in, and a non-Maestro project must not grow a
// `maestro_sessions/` directory. `fs`/`path` only — this ships inside maestro-session.cjs, which
// must stay free of `node:sqlite`.

import fs from "node:fs";
import path from "node:path";

import type { MaestroSession, SessionNameRole } from "./types.js";
import { claimsDirFor } from "./claims.js";
import { hasMaestroConfig, maestroProjectDirs } from "./gate-project.js";
import { readJson } from "./session-runtime.js";
import { isSessionStateUnreadable, updateSessionState } from "./session-state.js";
import { isDirLockBusy } from "./dir-lock.js";
import { ensureSessionPaths, isValidSessionId, resolveSessionId, sessionPathsFor } from "./session-paths.js";
import { mainCheckoutRoot } from "./worktree.js";

export type { SessionNameRole } from "./types.js";

/** The hook payload fields `titleFor` reads. Every field is optional and untrusted. */
export interface SessionNamePayload {
  hook_event_name?: unknown;
  session_id?: unknown;
  /** The session's custom title, present on SessionStart / UserPromptSubmit when one is set. */
  session_title?: unknown;
  /** SessionStart: startup | resume | clear | compact | fork. */
  source?: unknown;
  /** UserPromptSubmit: the submitted prompt text. */
  prompt?: unknown;
}

/** What a session's session.json says about its name, or null when it records none. */
export interface StoredSessionName {
  name: string;
  role: SessionNameRole | null;
  custom: boolean;
  applied: boolean;
}

const MANAGER_PREFIX = "maestro-mgr-";
const WORKER_PREFIX = "maestro-";

/** `maestro-<id8>` for a worker, `maestro-mgr-<id8>` for a manager. Null for an invalid session id. */
export function sessionNameFor(sessionId: unknown, role: SessionNameRole): string | null {
  if (!isValidSessionId(sessionId)) return null;
  const id8 = sessionId.slice(0, 8);
  return `${role === "manager" ? MANAGER_PREFIX : WORKER_PREFIX}${id8}`;
}

/** True iff `name` is one of the two names derived from `sessionId`, so not one the user chose. */
export function isGeneratedSessionName(sessionId: unknown, name: unknown): boolean {
  if (typeof name !== "string") return false;
  return name === sessionNameFor(sessionId, "worker") || name === sessionNameFor(sessionId, "manager");
}

/**
 * The role a skill or command name enters as, or null when it is neither entrance. Tolerant of a
 * leading `/` and a plugin namespace (`maestro:maestro-manager`), then an exact match — the same
 * tolerance the other entrance hooks use for their command names.
 */
export function entranceRoleFor(name: unknown): SessionNameRole | null {
  if (typeof name !== "string") return null;
  const bare = name.trim().replace(/^\//, "").split(":").pop() ?? "";
  if (bare === "maestro") return "worker";
  if (bare === "maestro-manager") return "manager";
  return null;
}

/**
 * The entrance a typed prompt starts with (`/maestro ...`, `/maestro-manager ...`), or null. Needed
 * because UserPromptSubmit fires BEFORE the UserPromptExpansion of the same prompt: without it the
 * first prompt of a typed `/maestro` would find no name recorded yet and apply nothing.
 */
export function promptEntranceRole(prompt: unknown): SessionNameRole | null {
  if (typeof prompt !== "string") return null;
  const first = prompt.trimStart().split(/\s/, 1)[0] ?? "";
  return first.startsWith("/") ? entranceRoleFor(first) : null;
}

function readState(statePath: string): Partial<MaestroSession> {
  const data = readJson<Partial<MaestroSession>>(statePath);
  return data && typeof data === "object" && !Array.isArray(data) ? data : {};
}

function storedFrom(state: Partial<MaestroSession>): StoredSessionName | null {
  const name = typeof state.session_name === "string" ? state.session_name.trim() : "";
  if (!name) return null;
  const role =
    state.session_name_role === "manager" || state.session_name_role === "worker" ? state.session_name_role : null;
  return { name, role, custom: state.session_name_custom === true, applied: state.session_name_applied === true };
}

/**
 * Merge `patch` into the session's session.json, creating the directory if needed. `451`: `revive` is true only
 * for the session's own start (SessionStart) and a `/maestro` entrance, which make the folder even for a session the
 * app's sweep deleted; any other write for a swept session is dropped (`ensureSessionPaths`).
 */
function patchState(claudeDir: string, sessionId: string, patch: Partial<MaestroSession>, revive: boolean): void {
  const paths = ensureSessionPaths(claudeDir, { session_id: sessionId }, undefined, { revive });
  if (!paths) return;
  // `451`: applied to a fresh read under the session's lock. A file that does not parse, or a lock held too long, is
  // left as it is: the name is not recorded (a title is never worth overwriting the state for).
  try {
    updateSessionState(paths.state, (fresh) => ({ ...fresh, ...patch }));
  } catch (err) {
    if (!isSessionStateUnreadable(err) && !isDirLockBusy(err)) throw err;
  }
}

/** The full name record in `sessionId`'s session.json, or null when none is recorded. */
export function storedSessionName(claudeDir: string, sessionId: unknown): StoredSessionName | null {
  const paths = sessionPathsFor(claudeDir, sessionId);
  if (!paths) return null;
  return storedFrom(readState(paths.state));
}

/** The name recorded in `sessionId`'s session.json, or null. What the epic and claim CLIs prefer. */
export function storedName(claudeDir: string, sessionId: unknown): string | null {
  return storedSessionName(claudeDir, sessionId)?.name ?? null;
}

/**
 * The project directory whose `.claude` the session-name hook should work on, or null when this is
 * not a Maestro project. Of `maestroProjectDirs` (the Maestro project enclosing `cwd`, its main
 * checkout, `CLAUDE_PROJECT_DIR`), the first one that already records a name for this session wins,
 * so a rename made while the session's cwd is a subfolder or another checkout reaches the record
 * the CLIs read. With no record anywhere, the first candidate.
 */
export function sessionProjectDir(cwd: string, sessionId: unknown, projectDirEnv?: string): string | null {
  const candidates = maestroProjectDirs(cwd, projectDirEnv);
  const recorded = candidates.find((dir) => storedName(path.join(dir, ".claude"), sessionId) !== null);
  return recorded ?? candidates[0] ?? null;
}

/**
 * Record `role`'s derived name for this session, unless a name is already recorded (the first
 * entrance wins, and a custom title recorded earlier is kept). Returns the session's name after the
 * call, or null when nothing applies (invalid id, no maestro.json).
 */
export function noteEntrance(claudeDir: string, sessionId: unknown, role: SessionNameRole): string | null {
  if (!isValidSessionId(sessionId) || !hasMaestroConfig(claudeDir)) return null;
  const existing = storedName(claudeDir, sessionId);
  if (existing) return existing;
  const name = sessionNameFor(sessionId, role);
  if (!name) return null;
  patchState(claudeDir, sessionId, { session_name: name, session_name_role: role, session_name_applied: false }, true);
  return name;
}

function listJson(dir: string): string[] {
  try {
    return fs.readdirSync(dir).filter((f) => f.endsWith(".json"));
  } catch {
    return [];
  }
}

function listDirs(dir: string): string[] {
  try {
    return fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name);
  } catch {
    return [];
  }
}

function roleOfName(name: string): SessionNameRole {
  return name.startsWith(MANAGER_PREFIX) ? "manager" : "worker";
}

/**
 * The name this session was recorded under before its directory was swept, or null. Looked up in
 * the main checkout's queue and epics, in this order:
 *
 *   1. a task claim held by this session id that recorded a `session_name` (covers a custom name);
 *   2. an epic (or `235` task scope) whose manager is `maestro-mgr-<id8>`;
 *   3. an epic (or task scope) with a worker named `maestro-<id8>`.
 */
export function rederiveSessionName(
  claudeDir: string,
  sessionId: unknown
): { name: string; role: SessionNameRole } | null {
  if (!isValidSessionId(sessionId)) return null;
  const root = mainCheckoutRoot(path.dirname(claudeDir));

  const claims = claimsDirFor(path.join(root, ".claude", "maestro-tasks"));
  for (const file of listJson(claims)) {
    const claim = readJson<{ session_id?: unknown; session_name?: unknown }>(path.join(claims, file));
    if (!claim || claim.session_id !== sessionId) continue;
    if (typeof claim.session_name === "string" && claim.session_name.trim()) {
      const name = claim.session_name.trim();
      return { name, role: roleOfName(name) };
    }
  }

  const manager = sessionNameFor(sessionId, "manager");
  const worker = sessionNameFor(sessionId, "worker");
  const stateFiles = ["epics", "managed-tasks"].flatMap((folder) => {
    const scopesRoot = path.join(root, ".claude", folder);
    return listDirs(scopesRoot).map((slug) => path.join(scopesRoot, slug, "state.json"));
  });
  let asWorker: string | null = null;
  for (const stateFile of stateFiles) {
    const state = readJson<{ manager?: { name?: unknown } | null; workers?: unknown }>(stateFile);
    if (!state) continue;
    if (manager && state.manager?.name === manager) return { name: manager, role: "manager" };
    const workers = Array.isArray(state.workers) ? (state.workers as { name?: unknown }[]) : [];
    if (worker && workers.some((w) => w && w.name === worker)) asWorker = worker;
  }
  return asWorker ? { name: asWorker, role: "worker" } : null;
}

function titleOf(payload: SessionNamePayload): string | null {
  return typeof payload.session_title === "string" && payload.session_title.trim()
    ? payload.session_title.trim()
    : null;
}

/**
 * The `sessionTitle` a SessionStart or UserPromptSubmit hook should emit, or null for none. Records
 * as a side effect: a custom title as the name, the applied flag, and a re-derived name.
 *
 *   - Not a Maestro session (no name recorded, nothing to re-derive): null, nothing written.
 *   - A custom `session_title` that differs from the recorded name: recorded as the name; null.
 *     This session's own generated name as the title is not custom and replaces nothing.
 *   - UserPromptSubmit: the recorded name, the first time only.
 *   - SessionStart: the recorded name every time; with no name recorded, the re-derived one.
 */
export function titleFor(claudeDir: string, payload: SessionNamePayload | null | undefined): string | null {
  if (!payload || typeof payload !== "object") return null;
  const event = payload.hook_event_name;
  if (event !== "SessionStart" && event !== "UserPromptSubmit") return null;
  const sessionId = resolveSessionId(payload);
  if (!sessionId || !hasMaestroConfig(claudeDir)) return null;

  const title = titleOf(payload);
  const custom = title && !isGeneratedSessionName(sessionId, title) ? title : null;
  const stored = storedSessionName(claudeDir, sessionId);

  if (!stored && event === "SessionStart") {
    const found = rederiveSessionName(claudeDir, sessionId);
    if (!found) return null;
    if (custom) {
      patchState(
        claudeDir,
        sessionId,
        {
          session_name: custom,
          session_name_role: found.role,
          session_name_custom: true,
          session_name_applied: true,
        },
        true
      );
      return null;
    }
    patchState(
      claudeDir,
      sessionId,
      {
        session_name: found.name,
        session_name_role: found.role,
        session_name_applied: true,
      },
      true
    );
    return title === found.name ? null : found.name;
  }
  if (!stored) return null;

  if (custom && custom !== stored.name) {
    patchState(
      claudeDir,
      sessionId,
      { session_name: custom, session_name_custom: true, session_name_applied: true },
      false
    );
    return null;
  }
  if (title === stored.name) {
    // Already the title: nothing to emit. Mark it applied so UserPromptSubmit stops trying.
    if (!stored.applied) patchState(claudeDir, sessionId, { session_name_applied: true }, false);
    return null;
  }

  // UserPromptSubmit applies it once; SessionStart re-applies it every time.
  if (event === "UserPromptSubmit" && stored.applied) return null;
  if (!stored.applied) patchState(claudeDir, sessionId, { session_name_applied: true }, false);
  return stored.name;
}
