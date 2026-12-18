// `268`: pure helpers behind the manager page (routes/manager.$key.tsx). No React, no IPC.

import type { ManagerPage, ManagerReplyResult, ManagerToolCall } from "../../../shared/ipc";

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

/** Whether the send button is usable: the manager can take a reply and there is something to send. */
export function canSendReply(page: ManagerPage | null, text: string, sending: boolean): boolean {
  return !!page && page.canReply && !sending && text.trim() !== "";
}
