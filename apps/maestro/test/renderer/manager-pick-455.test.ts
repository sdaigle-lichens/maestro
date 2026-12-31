// `455`: a picked answer shows once at every stage. Pure helpers of the manager page (renderer/src/utils/manager-page.ts):
// the "Sending..." row of a pick, its match against the transcript (`visiblePendingRows`), its confirmation by main
// (`confirmedPick`) and the question's message while a pick hides its list (`conversationEntryText`). Node project,
// no DOM: the page's state and clicks are in manager-page-455-dom.test.ts.

import { describe, it, expect } from "vitest";

import type { ManagerConversationEntry, ManagerPinnedQuestion } from "../../src/shared/ipc";
import {
  SENDING_PICK_LABEL,
  confirmedPick,
  conversationEntryText,
  pendingReplyLabel,
  unmatchedPendingReplies,
  visiblePendingRows,
  type PendingReply,
} from "../../src/renderer/src/utils/manager-page";

const QUESTION_ID = "m-3";
const PICKED_AT = "2026-12-31T10:00:00.000Z";
const MAIN_SENT = "2026-12-31T10:00:01.000Z";
const TRANSCRIPT_AFTER = "2026-12-31T10:00:02.000Z";
const BEFORE_PICK = "2026-12-31T09:59:59.000Z";

const question = (): ManagerConversationEntry => ({
  kind: "manager",
  id: QUESTION_ID,
  text: "[maestro-question] Which branch?",
  question: true,
});
const userRow = (id: string, text: string, at?: string): ManagerConversationEntry =>
  at === undefined ? { kind: "user", id, text } : { kind: "user", id, text, at };
const sending = (over: Partial<PendingReply> = {}): PendingReply => ({
  id: "pending-1",
  text: "1. main",
  sentAt: "",
  state: "waiting",
  sending: true,
  questionId: QUESTION_ID,
  pickedAt: PICKED_AT,
  ...over,
});
const waiting = (over: Partial<PendingReply> = {}): PendingReply => ({
  id: "pending-2",
  text: "1. main",
  sentAt: MAIN_SENT,
  state: "waiting",
  ...over,
});
const ids = (rows: PendingReply[]) => rows.map((r) => r.id);

describe("the Sending row of a pick (455)", () => {
  it("is labelled Sending… while main has not answered, and the waiting label once it has", () => {
    expect(pendingReplyLabel(sending())).toBe(SENDING_PICK_LABEL);
    expect(SENDING_PICK_LABEL).toBe("Sending…");
    expect(pendingReplyLabel(waiting())).not.toBe(SENDING_PICK_LABEL);
  });

  it("is never matched against the transcript by unmatchedPendingReplies, even when a same text row follows", () => {
    const rows = [question(), userRow("u1", "1. main", TRANSCRIPT_AFTER)];
    expect(ids(unmatchedPendingReplies(rows, [sending()]))).toEqual(["pending-1"]);
  });
});

describe("visiblePendingRows: the text shows once (455)", () => {
  it("hides the sending row when the transcript's user row for that question follows it", () => {
    const rows = [question(), userRow("u1", "1. main", TRANSCRIPT_AFTER)];
    expect(visiblePendingRows(rows, [sending()])).toEqual([]);
  });

  it("keeps the sending row while no transcript row answers the question", () => {
    expect(ids(visiblePendingRows([question()], [sending()]))).toEqual(["pending-1"]);
  });

  it("does not hide it for a same text row that comes before the question", () => {
    const rows = [userRow("u0", "1. main", BEFORE_PICK), question()];
    expect(ids(visiblePendingRows(rows, [sending()]))).toEqual(["pending-1"]);
  });

  it("does not hide it for a row of different text", () => {
    const rows = [question(), userRow("u1", "2. feature", TRANSCRIPT_AFTER)];
    expect(ids(visiblePendingRows(rows, [sending()]))).toEqual(["pending-1"]);
  });

  it("when the question's message is not loaded, hides only a matching row timed no earlier than the pick", () => {
    expect(visiblePendingRows([userRow("u1", "1. main", TRANSCRIPT_AFTER)], [sending()])).toEqual([]);
    expect(ids(visiblePendingRows([userRow("u0", "1. main", BEFORE_PICK)], [sending()]))).toEqual(["pending-1"]);
  });

  it("when the question's message is not loaded, a row without a time never hides it", () => {
    expect(ids(visiblePendingRows([userRow("u1", "1. main")], [sending()]))).toEqual(["pending-1"]);
  });

  it("one transcript row answers one pick: a waiting row already matched to it does not leave a second hidden one", () => {
    // Waiting row (main answered) takes the transcript row; the sending row for the same text stays visible.
    const rows = [question(), userRow("u1", "1. main", TRANSCRIPT_AFTER)];
    const left = visiblePendingRows(rows, [waiting(), sending()]);
    expect(ids(left)).toEqual(["pending-1"]);
  });

  it("a transcript row that arrives before main's answer shows the text once: the sending row is hidden, no waiting row", () => {
    const rows = [question(), userRow("u1", "1. main", TRANSCRIPT_AFTER)];
    expect(visiblePendingRows(rows, [sending()])).toEqual([]);
  });
});

describe("confirmedPick: main's answer turns the sending row into the waiting row (455)", () => {
  it("keeps the row id and takes main's text and send time", () => {
    const next = confirmedPick(sending(), { text: "1. main", state: "waiting", sentAt: MAIN_SENT }, []);
    expect(next).not.toBeNull();
    expect(next?.id).toBe("pending-1");
    expect(next?.sentAt).toBe(MAIN_SENT);
    expect(next?.sending).toBeUndefined();
    expect(next?.match).toBeDefined();
  });

  it("returns null for a text that gets no waiting row (a built-in slash command)", () => {
    expect(
      confirmedPick(sending({ text: "/clear" }), { text: "/clear", state: "waiting", sentAt: MAIN_SENT }, [])
    ).toBeNull();
  });

  it("after confirmation the waiting row is matched by the transcript as any waiting row", () => {
    const next = confirmedPick(sending(), { text: "1. main", state: "waiting", sentAt: MAIN_SENT }, []);
    const rows = [question(), userRow("u1", "1. main", TRANSCRIPT_AFTER)];
    expect(unmatchedPendingReplies(rows, next ? [next] : [])).toEqual([]);
  });
});

describe("the question's message while its list is hidden (455)", () => {
  const pinned: ManagerPinnedQuestion = {
    id: QUESTION_ID,
    text: "[maestro-question] Which branch?\n1. main\n2. feature",
    options: [
      { number: 1, text: "main", reply: "1. main" },
      { number: 2, text: "feature", reply: "2. feature" },
    ],
    displayText: "[maestro-question] Which branch?",
  };
  const entry = { id: QUESTION_ID, text: pinned.text };

  it("shows the option lines again when the list is hidden", () => {
    expect(conversationEntryText(entry, pinned, false)).toBe(pinned.text);
  });

  it("leaves the option lines out while the list shows them", () => {
    expect(conversationEntryText(entry, pinned, true)).toBe(pinned.displayText);
    expect(conversationEntryText(entry, pinned)).toBe(pinned.displayText);
  });
});
