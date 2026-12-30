// `446`: a short SessionStart reminder that tells a manager session to call `watch_epic` again.
//
// `watch_epic` (the epic channel server) starts the polling that wakes a manager when a worker reports, and
// it ends with the Claude process. The manager skill already says to call it after every relaunch, but a
// resumed manager skipped it, so the session-name hook adds one line of context at the start instead.
//
// WHEN. SessionStart with source `startup`, `resume` or `clear`: each is a new Claude process or a cleared
// conversation that no longer holds the call. Never `compact` (the process and its polling go on) and never
// `fork` (a second session of the same manager).
//
// WHO. Only a recorded manager, never a Docker worker:
//   1. by id: a scope whose `manager.session_id` is this session (`epicOfManagerSession`);
//   2. by name, when no scope records the id: `/clear` gives the session a new id while its title stays, and
//      a fresh `claude -n <name>` start from `openManagerPlan` has no id recorded yet. The payload's
//      `session_title` must equal a scope's recorded `manager.name` exactly (the managers rail joins a pane to
//      an epic by title the same way). A title that is this session's own generated worker name
//      (`maestro-<id8>`), or a session whose stored name record says `worker`, never matches. A name that
//      more than one scope records (a lone-task manager's tasks, two epics): no reminder. Never guess.
//
// WHAT. Text only: it approves nothing, writes nothing and never throws; any failure returns null, so the
// session starts as it did before.

import path from "node:path";

import { epicOfManagerSession, listManagerScopes, readEpicState } from "./epics.js";
import { isContainerWorker } from "./docker-worker.js";
import { sessionNameFor, storedSessionName } from "./session-name.js";
import { isValidSessionId } from "./session-paths.js";
import { mainCheckoutRoot } from "./worktree.js";

/** The SessionStart sources that get the reminder. */
export const MANAGER_REMINDER_SOURCES: readonly string[] = ["startup", "resume", "clear"];

export interface ManagerReminderInput {
  /** The session's project folder (any checkout of it). */
  projectDir: string;
  /** The SessionStart payload; every field untrusted. */
  payload: { hook_event_name?: unknown; session_id?: unknown; session_title?: unknown; source?: unknown } | null;
  env?: Record<string, string | undefined>;
}

/** The one or two lines of context for scope `slug`. */
export function managerReminderText(slug: string): string {
  const name = JSON.stringify(slug);
  return (
    `Maestro: this session is the manager of ${name}. Call the watch_epic tool with slug ${name} before you end your next turn: ` +
    "the inbox polling that wakes you ended with the previous process or conversation."
  );
}

/**
 * The one scope whose recorded manager name is exactly `title`; null when none or when two or more record it
 * (never guess). A scope whose state cannot be read throws to the caller, which then gives no reminder.
 */
function scopeByManagerName(main: string, title: string): string | null {
  const matches = listManagerScopes(main).filter((slug) => readEpicState(main, slug)?.manager?.name === title);
  return matches.length === 1 ? matches[0]! : null;
}

/** The scope this SessionStart reminds about, or null. Never throws. */
export function managerReminderScope(input: ManagerReminderInput): string | null {
  try {
    const { projectDir, payload } = input;
    if (!payload || typeof payload !== "object" || payload.hook_event_name !== "SessionStart") return null;
    if (typeof payload.source !== "string" || !MANAGER_REMINDER_SOURCES.includes(payload.source)) return null;
    const sessionId = payload.session_id;
    if (!isValidSessionId(sessionId)) return null;
    if (isContainerWorker(input.env ?? {})) return null;
    const main = mainCheckoutRoot(projectDir);
    const byId = epicOfManagerSession(main, sessionId);
    if (byId) return byId;
    const title = typeof payload.session_title === "string" ? payload.session_title.trim() : "";
    if (!title || title === sessionNameFor(sessionId, "worker")) return null;
    if (storedSessionName(path.join(projectDir, ".claude"), sessionId)?.role === "worker") return null;
    return scopeByManagerName(main, title);
  } catch {
    return null;
  }
}

/** The reminder a SessionStart hook adds as `additionalContext`, or null for none. Never throws. */
export function managerWatchReminder(input: ManagerReminderInput): string | null {
  const slug = managerReminderScope(input);
  return slug ? managerReminderText(slug) : null;
}
