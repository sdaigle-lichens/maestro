// `440`: pure decisions behind the manager page's chat view (routes/manager.$key.tsx) and its keyboard control
// (components/manager-reply-box.tsx, components/manager-question-options.tsx). No React, no DOM, no IPC. The one
// owner of the key rules the route and both components share.

import type { ManagerPage, ManagerQuestionOption } from "../../../shared/ipc";
import { highlightedOption, menuCard, moveOptionHighlight } from "./manager-page";

/**
 * Whether the "Working…" row shows at the end of the conversation: only while the page is live and herdr says the
 * manager works. Not a conversation entry, and it claims nothing about which tool runs.
 */
export function showWorkingRow(page: Pick<ManagerPage, "live" | "state">): boolean {
  return page.live && page.state === "working";
}

/** The visible row's text. */
export const WORKING_ROW_TEXT = "Working…";

/**
 * What the polite live region says: the sentence while the manager works, else empty. The region stays mounted and
 * its text changes only when a working period starts or ends, so a page refresh in between announces nothing again.
 */
export function workingAnnouncement(page: Pick<ManagerPage, "live" | "state">): string {
  return showWorkingRow(page) ? "The manager is working." : "";
}

/** How close to the bottom (in pixels) still counts as reading the end of the conversation. */
export const BOTTOM_MARGIN_PX = 48;

/** Whether a scroll position is at the bottom, or within `margin` pixels of it. */
export function isAtBottom(
  m: { scrollTop: number; scrollHeight: number; clientHeight: number },
  margin: number = BOTTOM_MARGIN_PX
): boolean {
  return m.scrollHeight - m.scrollTop - m.clientHeight <= margin;
}

/**
 * Why the conversation's content changed: `open` the page's first rows; `own-send` a row from the user's own send or
 * pick; `new-row` any other new row; `working-row` the working row appearing or disappearing; `replaced` rows changed
 * with nothing new (a waiting row replaced by its own transcript row, rows dropped out of the newest entries).
 */
export type ScrollCause = "open" | "own-send" | "new-row" | "working-row" | "replaced";

/** The ids of the rows the conversation shows: transcript entries, then the waiting rows still unmatched. */
export interface ConversationRowIds {
  entries: string[];
  pending: string[];
}

/**
 * Why the rows changed between two renders. `open` with no earlier rows. A new waiting row is `own-send` when the
 * user's own send or pick just added it. Otherwise a row counts as new only when the new transcript entries outnumber
 * the waiting rows that went away: a waiting row the transcript now shows (`unmatchedPendingReplies`) is the same
 * message, not a new one, so it is `replaced` and never raises the "New messages" button.
 */
export function rowChangeCause(
  prev: ConversationRowIds | null,
  next: ConversationRowIds,
  ownSend: boolean
): ScrollCause {
  if (!prev) return "open";
  const prevEntries = new Set(prev.entries);
  const prevPending = new Set(prev.pending);
  const nextPending = new Set(next.pending);
  const newEntries = next.entries.filter((id) => !prevEntries.has(id)).length;
  const newPending = next.pending.filter((id) => !prevPending.has(id)).length;
  const replaced = prev.pending.filter((id) => !nextPending.has(id)).length;
  if (newPending > 0 && ownSend) return "own-send";
  if (newPending > 0 || newEntries > replaced) return "new-row";
  return "replaced";
}

/**
 * What the conversation does after a change. `bottom`: go to the end. `keep`: keep the reading position.
 * `keep-and-flag`: keep it and show the "New messages" button. Opening and the user's own send always go to the end;
 * a new row follows only when the user was at the bottom; the working row or a replaced row alone never raises the
 * button (they keep a reader at the bottom there).
 */
export function scrollAfterChange(cause: ScrollCause, wasAtBottom: boolean): "bottom" | "keep" | "keep-and-flag" {
  if (cause === "open" || cause === "own-send") return "bottom";
  if (wasAtBottom) return "bottom";
  return cause === "new-row" ? "keep-and-flag" : "keep";
}

/**
 * A refused pick's sentence and what it is compared with. `refusedOn` is the page on screen when the refusal came;
 * `questionId` is the pinned question of the first page loaded after it (the reload the refusal causes, which may
 * itself replace or remove the question), `undefined` until that page arrives, `null` for no question.
 */
export interface PickNotice<P = unknown> {
  message: string;
  refusedOn: P;
  questionId?: string | null;
}

/**
 * The refusal sentence after a page load. The first page after the refusal sets the question it is compared with, so
 * the sentence survives the reload; a later page whose pinned question differs (changed or gone) clears it.
 */
export function pickNoticeAfterLoad<P extends { pinnedQuestion: { id: string } | null }>(
  notice: PickNotice<P> | null,
  page: P
): PickNotice<P> | null {
  if (!notice || page === notice.refusedOn) return notice;
  const id = page.pinnedQuestion?.id ?? null;
  if (notice.questionId === undefined) return { ...notice, questionId: id };
  return id === notice.questionId ? notice : null;
}

/** Which end of the option list a focus move lands on. */
export type OptionEntry = "first" | "last";

/** A key press as the helpers read it. */
export interface KeyPress {
  key: string;
  shiftKey?: boolean;
  altKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
}

const hasModifier = (k: KeyPress): boolean => !!(k.altKey || k.ctrlKey || k.metaKey);

/**
 * What Up or Down in the reply box does: move focus to the option list (Down to its first option, Up to its last,
 * the one nearest the box) only when the box is empty, its `/` and `@` list is closed and options are shown.
 * Null otherwise: the arrows keep moving the caret, or the completion list's highlight.
 */
export function replyBoxArrowTarget(
  k: KeyPress,
  box: { text: string; completionListOpen: boolean; optionsShown: boolean }
): OptionEntry | null {
  if (k.key !== "ArrowDown" && k.key !== "ArrowUp") return null;
  if (hasModifier(k) || k.shiftKey) return null;
  if (box.text !== "" || box.completionListOpen || !box.optionsShown) return null;
  return k.key === "ArrowDown" ? "first" : "last";
}

/**
 * What a key does in the focused option list. `move`: highlight that option number. `pick`: pick the highlighted
 * option through the page's pick path (which still checks `canPickOption`). `escape`: back to the reply box without
 * picking. `leave`: let the browser move focus on (Tab on the last option, Shift+Tab on the first), so focus is never
 * trapped. `none`: not handled here. Up/Down stop at the ends, as a Claude Code menu does.
 */
export type OptionListKeyAction =
  { kind: "move"; to: number } | { kind: "pick" } | { kind: "escape" } | { kind: "leave" } | { kind: "none" };

export function optionListKey(
  options: ManagerQuestionOption[],
  highlight: number | null,
  k: KeyPress
): OptionListKeyAction {
  const current = highlightedOption(options, highlight);
  if (!current || hasModifier(k)) return { kind: "none" };
  const at = options.indexOf(current);
  // The one-step move is `moveOptionHighlight`'s (non-null: `current` exists); Tab and Shift+Tab reuse it as Down and Up.
  const move = (key: "ArrowDown" | "ArrowUp"): OptionListKeyAction => ({
    kind: "move",
    to: moveOptionHighlight(options, highlight, key)!,
  });
  switch (k.key) {
    case "ArrowDown":
    case "ArrowUp":
      return move(k.key);
    case "Tab":
      if (k.shiftKey) return at === 0 ? { kind: "leave" } : move("ArrowUp");
      return at === options.length - 1 ? { kind: "leave" } : move("ArrowDown");
    case "Enter":
      return k.shiftKey ? { kind: "none" } : { kind: "pick" };
    case "Escape":
      return { kind: "escape" };
    default:
      return { kind: "none" };
  }
}

/**
 * The option highlighted when the list takes focus: `first` (entered by Tab, or Down from the reply box), `last`
 * (entered by Shift+Tab, or Up from the box), or the current highlight when the direction is unknown (a click, the
 * window regaining focus). Null with no options.
 */
export function optionOnEntry(
  options: ManagerQuestionOption[],
  highlight: number | null,
  entry: OptionEntry | null
): number | null {
  if (options.length === 0) return null;
  if (entry === "first") return options[0].number;
  if (entry === "last") return options[options.length - 1].number;
  return highlightedOption(options, highlight)?.number ?? null;
}

/** The short line under the option list naming its keys. */
export const OPTION_KEYS_HINT =
  "Keys: Up or Down from an empty reply box reaches the options; Up, Down, Tab move; Enter picks; Esc returns to the reply box.";

/** `449`: a chat row's time as shown: `label` on the row, `full` on hover, `iso` for the `<time>` element. */
export interface RowTime {
  label: string;
  full: string;
  iso: string;
}

/**
 * `449`: when a row was said, in the user's locale (`locale` undefined: the system's): the time only when it falls on
 * `now`'s local day, else the date and time; the full date and time on hover. Null when the row carries no time or
 * one that does not parse: the row then shows none.
 */
export function rowTime(at: string | undefined, now: Date = new Date(), locale?: string): RowTime | null {
  if (at === undefined) return null;
  const when = new Date(at);
  if (Number.isNaN(when.getTime())) return null;
  const today =
    when.getFullYear() === now.getFullYear() && when.getMonth() === now.getMonth() && when.getDate() === now.getDate();
  const label = today
    ? when.toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit" })
    : when.toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" });
  const full = when.toLocaleString(locale, { dateStyle: "full", timeStyle: "medium" });
  return { label, full, iso: when.toISOString() };
}

/**
 * `449`: whether the raw terminal screen above the menu card starts collapsed: only while the card shows Approve /
 * Reject (`menuCard` with an `approval` menu). With no buttons, or a permission prompt (whose command shows only on
 * that screen), it stays open.
 */
export function screenStartsCollapsed(page: ManagerPage): boolean {
  return menuCard(page)?.menu.kind === "approval";
}

/** `449`: the control's text that opens or closes the collapsed screen. */
export function terminalScreenToggleText(open: boolean): string {
  return open ? "Hide terminal screen" : "Show terminal screen";
}
