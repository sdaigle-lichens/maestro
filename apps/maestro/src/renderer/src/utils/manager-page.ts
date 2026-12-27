// `268`: pure helpers behind the manager page (routes/manager.$key.tsx). No React, no IPC.

import type {
  ManagerAnswerResult,
  ManagerMenu,
  ManagerMenuButton,
  ManagerOpenReviewResult,
  ManagerPage,
  ManagerQuestionOption,
  ManagerReplyResult,
  ManagerToolCall,
} from "../../../shared/ipc";

/** The heading a collapsed tool-activity row shows: the count, then the distinct tool names in first-use order. */
export function toolActivitySummary(calls: ManagerToolCall[]): string {
  const names = [...new Set(calls.map((c) => c.name))];
  const count = calls.length === 1 ? "1 tool call" : `${calls.length} tool calls`;
  return names.length ? `${count}: ${names.join(", ")}` : count;
}

/** The one-word state the page header shows. */
export function managerStateLabel(page: ManagerPage): string {
  if (page.herdr === "unavailable") return "herdr isn't running";
  if (!page.live || page.state === null) return "Not running in herdr";
  return page.state === "working" ? "Working" : page.state === "blocked" ? "Blocked" : "Waiting for you";
}

/** The plain-questions-off hint, one line. */
export const PLAIN_QUESTIONS_OFF_HINT =
  "This project's manager_plain_questions is off: this manager's questions may open menus this page cannot answer. Answer those in herdr.";

/**
 * What the reply box says after a send. `ok`: the text was typed into the pane (the draft is cleared). A
 * refusal or a failed call keeps the draft and shows main's ready-made sentence.
 */
export function replyOutcome(
  result: ManagerReplyResult | { ok: false; error: string }
): { sent: true } | { sent: false; message: string } {
  if (result.ok) return { sent: true };
  if ("error" in result) return { sent: false, message: `Nothing was sent: ${result.error}` };
  return { sent: false, message: result.message };
}

/**
 * Why the reply box is disabled, or null when it is usable. Not `page.replyBlockedReason`: those are the words of a
 * refused send ("Nothing was sent"), which read as a failure right after a reply that did go through.
 */
export function replyHint(page: ManagerPage): string | null {
  if (page.canReply) return null;
  if (page.state === "working") return "The manager is working. You can reply once it has finished its turn.";
  if (page.state === "blocked") return "The manager is blocked on a prompt: answer it in herdr.";
  return "This manager is not running in herdr.";
}

/** Whether the send button is usable: the manager can take a reply and there is something to send. */
export function canSendReply(page: ManagerPage | null, text: string, sending: boolean): boolean {
  return !!page && page.canReply && !sending && text.trim() !== "";
}

/** `269`: the label each menu button shows. */
export const MENU_BUTTON_LABELS: Record<ManagerMenuButton, string> = {
  approve: "Approve",
  reject: "Reject",
  allow: "Allow once",
  deny: "Deny",
};

/** `269`: the card's heading for a recognised menu. */
export function menuHeading(menu: ManagerMenu): string {
  return menu.kind === "approval"
    ? `Approval asked for task ${menu.task}${menu.stop ? ` (${menu.stop})` : ""}`
    : `Permission asked to use ${menu.tool}`;
}

/**
 * `269`: the menu card the page shows, or null when it shows none (then only the read-only screen and "answer
 * this in herdr"). Buttons need a blocked manager, a recognised menu and the screen it was read from, since
 * that screen is what an answer is checked against.
 */
export function menuCard(page: ManagerPage): { menu: ManagerMenu; screen: string } | null {
  if (page.state !== "blocked" || !page.menu || page.screen === null) return null;
  return { menu: page.menu, screen: page.screen };
}

/** `269`: whether a menu button is usable: a card is shown and no answer is in flight. */
export function canAnswerMenu(page: ManagerPage | null, sending: boolean): boolean {
  return !!page && !sending && menuCard(page) !== null;
}

/**
 * `269`: what the page says after a menu button. Every outcome reloads the page (the menu is gone, or the
 * screen moved on); nothing is ever retried. `ok` names the pressed button; a refusal or a failed call shows
 * main's sentence (`changed`: the screen differs from the one shown).
 */
export function answerOutcome(
  result: ManagerAnswerResult | { ok: false; error: string }
): { pressed: true; message: string } | { pressed: false; message: string } {
  if (result.ok) return { pressed: true, message: `${MENU_BUTTON_LABELS[result.button]} was pressed in herdr.` };
  if ("error" in result) return { pressed: false, message: `Nothing was sent: ${result.error}` };
  return { pressed: false, message: result.message };
}

/** `269`: the line shown after "Open review file": null when it opened, else why not. */
export function openReviewOutcome(result: ManagerOpenReviewResult | { ok: false; error: string }): string | null {
  if (result.ok) return null;
  if ("error" in result) return `Could not open the review file: ${result.error}`;
  return result.message;
}

/**
 * `362`: the option the pinned question's list highlights. The highlight is kept as an option number, since the
 * page reloads on every rail push with fresh option objects; a number the options no longer hold falls back to
 * the first option. Null when there are no options.
 */
export function highlightedOption(
  options: ManagerQuestionOption[],
  highlight: number | null
): ManagerQuestionOption | null {
  return options.find((o) => o.number === highlight) ?? options[0] ?? null;
}

/**
 * `362`: the option number the highlight moves to on Up or Down in the list: one step, stopping at the ends (no
 * wrap, as a Claude Code menu). Any other key leaves it where it is. Null when there are no options.
 */
export function moveOptionHighlight(
  options: ManagerQuestionOption[],
  highlight: number | null,
  key: string
): number | null {
  const current = highlightedOption(options, highlight);
  if (!current) return null;
  const at = options.indexOf(current);
  const step = key === "ArrowDown" ? 1 : key === "ArrowUp" ? -1 : 0;
  return options[Math.min(options.length - 1, Math.max(0, at + step))].number;
}

/** `362`: whether an option pick may be sent: the same rule as the reply box's send, without the text check. */
export function canPickOption(page: ManagerPage | null, sending: boolean): boolean {
  return !!page && page.canReply && !sending;
}
