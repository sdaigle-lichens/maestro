// `268`: the pure helpers behind the manager page (renderer/src/utils/manager-page.ts). Plain functions over
// ManagerPage and ManagerReplyResult values: no jsdom, no IPC, node unit project. `414`: the reply while the
// manager works, the separate pick rule, and the waiting row against recorded transcript shapes.

import { describe, it, expect } from "vitest";

import type { ManagerConversationEntry, ManagerPage } from "../../src/shared/ipc";
import {
  WORKING_REPLY_HINT,
  canPickOption,
  canSendReply,
  highlightedOption,
  managerStateLabel,
  moveOptionHighlight,
  pendingReplyLabel,
  pickHint,
  pickOutcome,
  replyHint,
  replyOutcome,
  toolActivitySummary,
  unmatchedPendingReplies,
  type PendingReply,
} from "../../src/renderer/src/utils/manager-page";

function page(over: Partial<ManagerPage> = {}): ManagerPage {
  return {
    key: "/r#billing",
    slug: "billing",
    projectName: "alpha",
    projectRoot: "/r",
    herdr: "ok",
    live: true,
    paneId: "w1:p1",
    state: "waiting",
    canReply: true,
    replyBlockedReason: null,
    canPickOption: true,
    pickBlockedReason: null,
    entries: [],
    omittedEntries: 0,
    pinnedQuestion: null,
    screen: null,
    plainQuestionsOff: false,
    ...over,
  };
}

describe("toolActivitySummary (268)", () => {
  it("counts the calls and lists each tool name once, in first-use order", () => {
    expect(
      toolActivitySummary([
        { name: "Bash", detail: "ls" },
        { name: "Read", detail: "a.ts" },
        { name: "Bash", detail: "" },
      ])
    ).toBe("3 tool calls: Bash, Read");
    expect(toolActivitySummary([{ name: "Skill", detail: "" }])).toBe("1 tool call: Skill");
  });
});

describe("managerStateLabel (268)", () => {
  it("names herdr's absence, a manager not live, and each live state", () => {
    expect(managerStateLabel(page({ herdr: "unavailable", live: false, state: null }))).toBe("herdr isn't running");
    expect(managerStateLabel(page({ live: false, state: null }))).toBe("Not running in herdr");
    expect(managerStateLabel(page({ state: "working" }))).toBe("Working");
    expect(managerStateLabel(page({ state: "blocked" }))).toBe("Blocked");
    expect(managerStateLabel(page({ state: "waiting" }))).toBe("Waiting for you");
  });
});

describe("replyOutcome (268)", () => {
  it("clears the draft only on a sent reply, and hands on the state and time it was sent at", () => {
    const sentAt = "2026-12-27T10:00:00.000Z";
    expect(replyOutcome({ ok: true, state: "working", sentAt })).toEqual({ sent: true, state: "working", sentAt });
    expect(replyOutcome({ ok: true, state: "waiting", sentAt })).toEqual({ sent: true, state: "waiting", sentAt });
  });

  it("shows main's refusal sentence as given (blocked since the page loaded keeps the draft)", () => {
    const message = "The manager is blocked on a prompt. Nothing was sent: answer it in herdr.";
    expect(replyOutcome({ ok: false, reason: "blocked", message })).toEqual({ sent: false, message });
  });

  it("reads a failed IPC call as nothing sent", () => {
    expect(replyOutcome({ ok: false, error: "boom" })).toEqual({ sent: false, message: "Nothing was sent: boom" });
  });
});

describe("replyHint", () => {
  it("says why the box is disabled without claiming a send failed", () => {
    const busy = { canReply: false, replyBlockedReason: "Busy. Nothing was sent." };
    expect(replyHint(page())).toBeNull();
    expect(replyHint(page({ ...busy, state: "blocked" }))).toBe(
      "The manager is blocked on a prompt: answer it in herdr."
    );
    expect(replyHint(page({ ...busy, live: false, state: null }))).toBe("This manager is not running in herdr.");
  });

  it("(414) says the manager is working and that the message is read during or after the current turn", () => {
    const working = page({ state: "working", canReply: true, canPickOption: false });
    expect(replyHint(working)).toBe(WORKING_REPLY_HINT);
    expect(WORKING_REPLY_HINT).toMatch(/working/);
    expect(WORKING_REPLY_HINT).toMatch(/during or after its current turn/);
  });

  it("(414) never holds 'Nothing was sent' in any state, even when main's refusal words do", () => {
    const refusal = "Refused. Nothing was sent.";
    const pages = [
      page(),
      page({ state: "working", canPickOption: false, pickBlockedReason: refusal }),
      page({ state: "blocked", canReply: false, replyBlockedReason: refusal, canPickOption: false }),
      page({ live: false, state: null, canReply: false, replyBlockedReason: refusal, canPickOption: false }),
      page({ herdr: "unavailable", live: false, state: null, canReply: false, replyBlockedReason: refusal }),
      page({ state: "waiting", canReply: false, replyBlockedReason: refusal }),
    ];
    for (const p of pages) {
      expect(replyHint(p) ?? "").not.toMatch(/Nothing was sent/);
      expect(pickHint(p) ?? "").not.toMatch(/Nothing was sent/);
    }
  });
});

describe("canSendReply (268)", () => {
  it("needs a page that can reply, text that is not blank, and no send in flight", () => {
    expect(canSendReply(page(), "yes", false)).toBe(true);
    expect(canSendReply(null, "yes", false)).toBe(false);
    expect(canSendReply(page({ canReply: false, state: "blocked" }), "yes", false)).toBe(false);
    expect(canSendReply(page({ canReply: true, canPickOption: false, state: "working" }), "yes", false)).toBe(true);
    expect(canSendReply(page(), "  \n", false)).toBe(false);
    expect(canSendReply(page(), "yes", true)).toBe(false);
  });
});

describe("highlightedOption, moveOptionHighlight and canPickOption (362)", () => {
  const opts = [
    { number: 1, text: "Yes", reply: "1. Yes" },
    { number: 2, text: "No", reply: "2. No" },
    { number: 3, text: "Later", reply: "3. Later" },
  ];

  it("highlights the first option until one is picked, and falls back to it for a stale number", () => {
    expect(highlightedOption(opts, null)?.number).toBe(1);
    expect(highlightedOption(opts, 2)?.number).toBe(2);
    expect(highlightedOption(opts, 9)?.number).toBe(1);
    expect(highlightedOption([], null)).toBeNull();
  });

  it("moves one option per arrow key and stops at both ends", () => {
    expect(moveOptionHighlight(opts, null, "ArrowDown")).toBe(2);
    expect(moveOptionHighlight(opts, 2, "ArrowDown")).toBe(3);
    expect(moveOptionHighlight(opts, 3, "ArrowDown")).toBe(3);
    expect(moveOptionHighlight(opts, 1, "ArrowUp")).toBe(1);
    expect(moveOptionHighlight(opts, 3, "ArrowUp")).toBe(2);
  });

  it("keeps the highlight on any other key and from a stale number moves from the first option", () => {
    expect(moveOptionHighlight(opts, 2, "a")).toBe(2);
    expect(moveOptionHighlight(opts, 9, "ArrowDown")).toBe(2);
    expect(moveOptionHighlight([], null, "ArrowDown")).toBeNull();
  });

  it("(414) allows a pick only by its own rule, page.canPickOption, with no pick in flight", () => {
    expect(canPickOption(null, false)).toBe(false);
    expect(canPickOption(page({ canPickOption: false }), false)).toBe(false);
    expect(canPickOption(page({ canPickOption: true }), true)).toBe(false);
    expect(canPickOption(page({ canPickOption: true }), false)).toBe(true);
    // A working manager takes a reply but not a pick.
    expect(canPickOption(page({ state: "working", canReply: true, canPickOption: false }), false)).toBe(false);
  });

  it("(414) says why a pick can't be taken, with no hint while it can", () => {
    expect(pickHint(page())).toBeNull();
    expect(pickHint(page({ state: "working", canPickOption: false }))).toBe(
      "The manager is working: pick an option once it has finished its turn."
    );
    expect(pickHint(page({ state: "blocked", canReply: false, canPickOption: false }))).toBe(
      "The manager is blocked on a prompt: answer it in herdr."
    );
    expect(pickHint(page({ live: false, state: null, canReply: false, canPickOption: false }))).toBe(
      "This manager is not running in herdr."
    );
  });
});

describe("pickOutcome (414)", () => {
  it("hands on the reply main typed and when, or main's refusal sentence", () => {
    const sentAt = "2026-12-27T10:00:00.000Z";
    expect(pickOutcome({ ok: true, reply: "2. No", sentAt })).toEqual({ sent: true, reply: "2. No", sentAt });
    const message = "The manager is working. Nothing was sent: pick an option once it has finished its turn.";
    expect(pickOutcome({ ok: false, reason: "working", message })).toEqual({ sent: false, message });
    expect(pickOutcome({ ok: false, reason: "changed", message: "moved on" })).toEqual({
      sent: false,
      message: "moved on",
    });
    expect(pickOutcome({ ok: false, error: "boom" })).toEqual({ sent: false, message: "Nothing was sent: boom" });
  });
});

describe("unmatchedPendingReplies and pendingReplyLabel (414)", () => {
  const sentAt = "2026-12-27T10:00:00.000Z";
  const sent = (
    text: string,
    id = "pending-1",
    at = sentAt,
    state: PendingReply["state"] = "working"
  ): PendingReply => ({
    id,
    text,
    sentAt: at,
    state,
  });
  // Rows as conversationEntries builds them from the SDK reader's messages (user rows carry the transcript's
  // `timestamp` as `at`).
  const older: ManagerConversationEntry = { kind: "user", id: "u0", text: "go on", at: "2026-12-27T09:00:00.000Z" };
  const managerText: ManagerConversationEntry = { kind: "manager", id: "a1", text: "Working on 412.", question: false };
  const tools: ManagerConversationEntry = { kind: "tools", id: "a2", calls: [{ name: "Bash", detail: "ls" }] };

  it("keeps the waiting row while the message is only queued: the reader returns no row for an enqueue line", () => {
    // Recorded shape: `{"type":"queue-operation","operation":"enqueue","content":"go on"}` has no uuid, so the
    // transcript the page reads holds only what came before it.
    const pending = [sent("go on")];
    expect(unmatchedPendingReplies([older, managerText, tools], pending)).toEqual(pending);
  });

  it("keeps the waiting row for a message absorbed mid-turn: the queued_command attachment never becomes a row", () => {
    // Recorded shape: queue-operation remove (absorbed_mid_turn), then an attachment of type queued_command in the
    // chain; the reader drops attachments, so the transcript after the turn shows only the manager's text.
    const after: ManagerConversationEntry = { kind: "manager", id: "a3", text: "Noted, moving on.", question: false };
    const pending = [sent("go on")];
    expect(unmatchedPendingReplies([older, managerText, tools, after], pending)).toEqual(pending);
  });

  it("turns into the transcript's user row once the message is submitted as the next prompt", () => {
    // Recorded shape: queue-operation dequeue, then an ordinary user message whose content is the text, written
    // after the send; herdr's paste may add trailing whitespace or a newline.
    const row: ManagerConversationEntry = { kind: "user", id: "u1", text: "go on\n", at: "2026-12-27T10:00:05.000Z" };
    expect(unmatchedPendingReplies([older, managerText, tools, row], [sent(" go on ")])).toEqual([]);
  });

  it("never matches a row recorded before the send, or one with no timestamp", () => {
    const noAt: ManagerConversationEntry = { kind: "user", id: "u2", text: "go on" };
    const pending = [sent("go on")];
    expect(unmatchedPendingReplies([older], pending)).toEqual(pending);
    expect(unmatchedPendingReplies([noAt], pending)).toEqual(pending);
  });

  it("matches one to one: two identical sends need two rows, oldest send first", () => {
    const first = sent("yes", "pending-1", "2026-12-27T10:00:00.000Z");
    const second = sent("yes", "pending-2", "2026-12-27T10:01:00.000Z");
    const row1: ManagerConversationEntry = { kind: "user", id: "u1", text: "yes", at: "2026-12-27T10:00:10.000Z" };
    const row2: ManagerConversationEntry = { kind: "user", id: "u2", text: "yes", at: "2026-12-27T10:01:10.000Z" };
    expect(unmatchedPendingReplies([row1], [second, first])).toEqual([second]);
    expect(unmatchedPendingReplies([row1, row2], [second, first])).toEqual([]);
    // A row between the sends answers only the first: the second still waits.
    expect(unmatchedPendingReplies([row1], [first, second])).toEqual([second]);
  });

  it("matches at the boundary: a row stamped the same instant as the send matches, one ms earlier does not", () => {
    const pending = [sent("go on")];
    const same: ManagerConversationEntry = { kind: "user", id: "u1", text: "go on", at: sentAt };
    const early: ManagerConversationEntry = { kind: "user", id: "u1", text: "go on", at: "2026-12-27T09:59:59.999Z" };
    expect(unmatchedPendingReplies([same], pending)).toEqual([]);
    expect(unmatchedPendingReplies([early], pending)).toEqual(pending);
  });

  it("(414) pickHint never holds 'Nothing was sent', whatever main's refusal words say", () => {
    const states: [ManagerPage["state"], boolean][] = [
      ["waiting", true],
      ["waiting", false],
      ["working", false],
      ["blocked", false],
      [null, false],
    ];
    for (const [state, live] of states) {
      const p = page({ state, live, canPickOption: false, pickBlockedReason: "Nothing was sent: refused" });
      const hint = pickHint(p);
      if (hint !== null) expect(hint).not.toMatch(/Nothing was sent/);
    }
    expect(pickHint(page({ canPickOption: true }))).toBeNull();
  });

  it("ignores manager, input and tool rows with the same text", () => {
    const input: ManagerConversationEntry = { kind: "input", id: "i1", text: "go on" };
    const mine: ManagerConversationEntry = { kind: "manager", id: "a9", text: "go on", question: false };
    const pending = [sent("go on")];
    expect(unmatchedPendingReplies([input, mine], pending)).toEqual(pending);
  });

  it("labels a waiting row with only what is known: sent, no confirmation it was read", () => {
    expect(pendingReplyLabel(sent("x"))).toBe(
      "Sent while the manager was working · no confirmation yet that it was read"
    );
    expect(pendingReplyLabel(sent("x", "p", sentAt, "waiting"))).toBe("Sent · no confirmation yet that it was read");
    for (const s of ["working", "waiting"] as const) {
      const label = pendingReplyLabel(sent("x", "p", sentAt, s));
      expect(label).toMatch(/^Sent/);
      // True also after the manager absorbed it mid-turn: neither "read" nor "unread / waiting to be read".
      expect(label).not.toMatch(/has read|unread|waiting|to read it/i);
    }
  });
});
