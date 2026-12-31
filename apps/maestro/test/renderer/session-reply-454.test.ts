// `454`: the reply box's pure state for a worker's tab and an other session's page (renderer utils/session-reply.ts):
// what a result does to the box (sent or refused), the draft a refusal keeps, the standing hint and the Docker fold
// note. The send itself is main's (sessions:reply), covered under test/core. Unit only: no React, no IPC.

import { describe, expect, it } from "vitest";

import {
  DOCKER_FOLD_NOTE,
  WORKER_MANAGER_NOT_TOLD_HINT,
  foldNote,
  sessionDraftKey,
  sessionReplyHint,
  sessionReplyOutcome,
} from "../../src/renderer/src/utils/session-reply";
import { clearDraft, readDraft, saveDraft } from "../../src/renderer/src/utils/reply-box";
import type { SessionReplyRef, SessionReplyResult } from "../../src/shared/ipc";

const WORKER: SessionReplyRef = { kind: "worker", key: "/proj#billing", worker: "w-host" };
const OTHER: SessionReplyRef = { kind: "other", id: "s-other" };
const SENT_AT = "2026-12-31T10:00:00.000Z";

describe("a reply result sets the box (454)", () => {
  it("a sent result is shown as sent, with the text herdr typed (a Docker worker's folded to one line)", () => {
    const out = sessionReplyOutcome({
      ok: true,
      state: "waiting",
      sentAt: SENT_AT,
      sentText: "line one line two",
    } as SessionReplyResult);
    expect(out).toEqual({ sent: true, state: "waiting", sentAt: SENT_AT, sentText: "line one line two" });
  });

  it("a working chat's sent result keeps its state", () => {
    expect(
      sessionReplyOutcome({ ok: true, state: "working", sentAt: SENT_AT, sentText: "go" } as SessionReplyResult)
    ).toMatchObject({ sent: true, state: "working" });
  });

  it("a refusal shows main's sentence and its reason, and is not sent (the draft is kept by the caller)", () => {
    const out = sessionReplyOutcome({
      ok: false,
      reason: "blocked",
      message: "The worker is blocked on a question.",
    } as SessionReplyResult);
    expect(out).toEqual({ sent: false, message: "The worker is blocked on a question.", reason: "blocked" });
  });

  it("a failed call (the IPC itself) reads as an error, with nothing sent", () => {
    expect(sessionReplyOutcome({ ok: false, error: "IPC went away" })).toEqual({
      sent: false,
      message: "Nothing was sent: IPC went away",
      reason: "error",
    });
  });
});

describe("a refused draft is kept, per chat (454)", () => {
  it("a draft saved for a chat is still there after a refusal, and each chat keeps its own", () => {
    const wKey = sessionDraftKey(WORKER);
    const oKey = sessionDraftKey(OTHER);
    saveDraft(wKey, "half-typed answer");
    saveDraft(oKey, "other draft");
    const out = sessionReplyOutcome({ ok: false, reason: "menu", message: "A menu is open." } as SessionReplyResult);
    expect(out.sent).toBe(false);
    expect(readDraft(wKey)).toBe("half-typed answer");
    expect(readDraft(oKey)).toBe("other draft");
    clearDraft(wKey);
    clearDraft(oKey);
  });

  it("a worker's and an other session's draft keys differ, and neither is the same key for two different chats", () => {
    const keys = [
      sessionDraftKey(WORKER),
      sessionDraftKey(OTHER),
      sessionDraftKey({ kind: "worker", key: "/proj#billing", worker: "w-dock" }),
      sessionDraftKey({ kind: "other", id: "s-two" }),
    ];
    expect(new Set(keys).size).toBe(4);
    expect(sessionDraftKey(WORKER)).not.toBe(sessionDraftKey({ kind: "worker", key: "/proj#ops", worker: "w-host" }));
  });
});

describe("the chat's reply hint (454)", () => {
  it("before the chat has loaded, or while it can take a reply, there is no hint", () => {
    expect(sessionReplyHint(null)).toBeNull();
    expect(sessionReplyHint({ canReply: true, replyBlockedReason: null })).toBeNull();
  });

  it("a blocked chat shows main's true reason", () => {
    expect(sessionReplyHint({ canReply: false, replyBlockedReason: "This worker's pane is not matched to it." })).toBe(
      "This worker's pane is not matched to it."
    );
  });

  it("a disabled chat with no reason given shows the generic sentence, never an empty line", () => {
    expect(sessionReplyHint({ canReply: false, replyBlockedReason: null })).toBe(
      "This session can't take a reply right now."
    );
  });

  it("a worker's standing hint says its manager is not told of the message", () => {
    expect(WORKER_MANAGER_NOT_TOLD_HINT).toBe("The worker's manager is not told of this message.");
  });
});

describe("the Docker fold note (454)", () => {
  it("a Docker worker's draft of several lines shows the note; a single line or a host worker's draft does not", () => {
    expect(foldNote(true, "first\nsecond")).toBe(DOCKER_FOLD_NOTE);
    expect(foldNote(true, "first\r\nsecond")).toBe(DOCKER_FOLD_NOTE);
    expect(foldNote(true, "one line")).toBeNull();
    expect(foldNote(false, "first\nsecond")).toBeNull();
  });

  it("blank lines around the text do not count as several lines", () => {
    expect(foldNote(true, "\n  one line  \n")).toBeNull();
    expect(foldNote(true, "")).toBeNull();
  });
});
