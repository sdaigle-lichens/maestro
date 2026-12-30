// `443`: the sidebar's "Other sessions": live Claude sessions that are not a manager on the rail and not a worker of a
// live manager (main's `sessions.other()`, from herdr's live panes plus fresh heartbeats). Not pushed: the provider
// polls it. Pure helpers for the entry, its tooltip and its page.

import type { OtherSession, OtherSessionsSnapshot } from "../../../shared/ipc";

/** How often the provider asks main again (also on every rail push). */
export const OTHER_SESSIONS_POLL_MS = 7_000;

/** How often an open "Other sessions" chat is read again. */
export const OTHER_CHAT_POLL_MS = 5_000;

const STATE_LABEL: Record<OtherSession["state"], string> = {
  working: "Working",
  waiting: "Waiting",
  blocked: "Blocked",
  live: "Live",
};

export function otherSessionStateLabel(state: OtherSession["state"]): string {
  return STATE_LABEL[state];
}

/** Two letters for the entry: the first letters of the name's first two words, else its first two characters. */
export function otherSessionInitials(name: string): string {
  const words = name.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  if (words.length >= 2) return (words[0]![0]! + words[1]![0]!).toUpperCase();
  const word = words[0] ?? name.trim();
  return (word.slice(0, 2) || "?").toUpperCase();
}

/** `448`: the rectangle's second line: the state in words, and "no herdr pane" when only a heartbeat found it. */
export function otherSessionStateLine(s: Pick<OtherSession, "state" | "paneId">): string {
  return s.paneId ? otherSessionStateLabel(s.state) : `${otherSessionStateLabel(s.state)} (no herdr pane)`;
}

/** The last folder name of a path. */
function folderName(p: string): string {
  return p.split(/[\\/]/).filter(Boolean).pop() ?? p;
}

/** The entry's tooltip: name, project (and worktree), state. */
export function otherSessionTooltipLines(s: OtherSession): string[] {
  const lines = [s.name, `Project: ${s.projectName}`];
  if (s.worktree) lines.push(`Worktree: ${folderName(s.worktree)}`);
  lines.push(otherSessionStateLine(s));
  return lines;
}

/**
 * The session a page shows: `loading` before the first list, `gone` once the list no longer has it (it ended:
 * closed sessions appear nowhere in the app; it is shown again when a later list has it, e.g. after the computer slept).
 */
export function otherSessionStatus(
  snapshot: OtherSessionsSnapshot | null,
  id: string
): { status: "loading" } | { status: "gone" } | { status: "live"; session: OtherSession } {
  if (snapshot === null) return { status: "loading" };
  const session = snapshot.sessions.find((s) => s.id === id);
  return session ? { status: "live", session } : { status: "gone" };
}
