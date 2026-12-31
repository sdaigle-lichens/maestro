// `454`: pure helpers behind the reply box of a worker's tab (`worker-chat.tsx`) and of an other session's page
// (`routes/session.$id.tsx`). No React, no IPC. The send goes through `sessions.reply(ref, text)`: the typed session
// ref, never a pane id; main judges every send again in full, so a box shown as usable can still be refused.

import type { SessionReplyRef, SessionReplyResult } from "../../../shared/ipc";

/** The draft key of a chat (`reply-box.ts` keeps one draft per key): never the same as a manager key or another chat's. */
export function sessionDraftKey(ref: SessionReplyRef): string {
  return ref.kind === "worker" ? `worker:${ref.key}#${ref.worker}` : `other:${ref.id}`;
}

/**
 * What the box does after `sessions:reply`. `sent`: herdr typed `sentText` (a Docker worker's folded to one line):
 * the waiting row shows and matches that text. Refused or a failed call: the draft stays and main's sentence shows;
 * `reason` lets a worker's tab drop itself when the worker finished.
 */
export function sessionReplyOutcome(
  result: SessionReplyResult | { ok: false; error: string }
):
  | { sent: true; state: "waiting" | "working"; sentAt: string; sentText: string }
  | { sent: false; message: string; reason: SessionReplyRefusal | "error" } {
  if (result.ok) return { sent: true, state: result.state, sentAt: result.sentAt, sentText: result.sentText };
  if ("error" in result) return { sent: false, message: `Nothing was sent: ${result.error}`, reason: "error" };
  return { sent: false, message: result.message, reason: result.reason };
}

export type SessionReplyRefusal = Extract<SessionReplyResult, { ok: false }>["reason"];

/** The worker tab's standing hint: a message typed here reaches the worker only, as one typed in herdr. */
export const WORKER_MANAGER_NOT_TOLD_HINT = "The worker's manager is not told of this message.";

/** A Docker worker's box, once the draft has several lines: herdr types it as one line. */
export const DOCKER_FOLD_NOTE =
  "This worker runs in Docker: its message is sent as one line, the line breaks become spaces.";

/** The fold note to show, or null: only a Docker worker's box (`replyFolds`) with a draft of several lines. */
export function foldNote(replyFolds: boolean, text: string): string | null {
  return replyFolds && /[\r\n]/.test(text.trim()) ? DOCKER_FOLD_NOTE : null;
}

/**
 * The disabled box's line, or null when the box is usable. Main's `replyBlockedReason` is the true reason (no herdr
 * pane, a Docker worker whose pane can't be matched to the session, blocked, finished...); a missing one reads as a
 * generic sentence. Before the chat has loaded the box says nothing and stays disabled.
 */
export function sessionReplyHint(
  conversation: { canReply: boolean; replyBlockedReason: string | null } | null
): string | null {
  if (!conversation || conversation.canReply) return null;
  return conversation.replyBlockedReason ?? "This session can't take a reply right now.";
}
