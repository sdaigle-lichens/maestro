// `440`: the pure decisions behind the manager page's chat view and its keyboard control (renderer/src/utils/
// manager-page-view.ts). Plain functions over ManagerPage values and key presses: no jsdom, no DOM, node unit project.
// The route's scroll, focus and notice wiring is not reachable here (no DOM test setup in this project): it is a hand check.

import { describe, it, expect } from "vitest";

import type { ManagerConversationEntry, ManagerPage, ManagerQuestionOption } from "../../src/shared/ipc";
import {
  canPickOption,
  moveOptionHighlight,
  unmatchedPendingReplies,
  type PendingReply,
} from "../../src/renderer/src/utils/manager-page";
import {
  BOTTOM_MARGIN_PX,
  OPTION_KEYS_HINT,
  isAtBottom,
  optionListKey,
  optionOnEntry,
  pickNoticeAfterLoad,
  replyBoxArrowTarget,
  rowChangeCause,
  scrollAfterChange,
  showWorkingRow,
  workingAnnouncement,
  WORKING_ROW_TEXT,
  type KeyPress,
} from "../../src/renderer/src/utils/manager-page-view";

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
    needsPerson: false,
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

const opts: ManagerQuestionOption[] = [
  { number: 1, text: "Yes", reply: "1. Yes" },
  { number: 2, text: "No", reply: "2. No" },
  { number: 3, text: "Later", reply: "3. Later" },
];
const key = (k: string, mods: Partial<KeyPress> = {}): KeyPress => ({ key: k, ...mods });

describe("showWorkingRow and workingAnnouncement (440)", () => {
  it("shows the row only while the page is live and working", () => {
    expect(showWorkingRow(page({ live: true, state: "working" }))).toBe(true);
    expect(showWorkingRow(page({ live: false, state: "working" }))).toBe(false);
  });

  it("hides the row for waiting, blocked and null states and when not live", () => {
    expect(showWorkingRow(page({ state: "waiting" }))).toBe(false);
    expect(showWorkingRow(page({ state: "blocked" }))).toBe(false);
    expect(showWorkingRow(page({ live: false, state: null }))).toBe(false);
    expect(showWorkingRow(page({ live: true, state: null }))).toBe(false);
  });

  it("announces the sentence only at the start of a working period, empty otherwise", () => {
    expect(workingAnnouncement(page({ state: "working" }))).toBe("The manager is working.");
    // A page refresh inside the same working period gives the same text: nothing new to announce.
    expect(workingAnnouncement(page({ state: "working", entries: [] }))).toBe("The manager is working.");
    expect(workingAnnouncement(page({ state: "waiting" }))).toBe("");
    expect(workingAnnouncement(page({ live: false, state: "working" }))).toBe("");
  });

  it("names the row with plain text, not a tool or a claim about which tool runs", () => {
    expect(WORKING_ROW_TEXT).toBe("Working…");
  });
});

describe("isAtBottom (440)", () => {
  it("counts exactly the margin as at the bottom, one pixel more as away", () => {
    expect(BOTTOM_MARGIN_PX).toBe(48);
    // scrollHeight 1000, clientHeight 400: distance = 600 - scrollTop.
    expect(isAtBottom({ scrollTop: 552, scrollHeight: 1000, clientHeight: 400 })).toBe(true);
    expect(isAtBottom({ scrollTop: 551, scrollHeight: 1000, clientHeight: 400 })).toBe(false);
    expect(isAtBottom({ scrollTop: 600, scrollHeight: 1000, clientHeight: 400 })).toBe(true);
  });

  it("counts a conversation shorter than the view as at the bottom", () => {
    expect(isAtBottom({ scrollTop: 0, scrollHeight: 300, clientHeight: 400 })).toBe(true);
  });
});

describe("rowChangeCause (440)", () => {
  const prev = { entries: ["a", "b"], pending: [] as string[] };

  it("is open with no earlier rows", () => {
    expect(rowChangeCause(null, prev, false)).toBe("open");
  });

  it("is own-send for a new waiting row the user's own send added", () => {
    expect(rowChangeCause(prev, { entries: ["a", "b"], pending: ["p1"] }, true)).toBe("own-send");
  });

  it("is new-row for a new waiting row without an own send", () => {
    expect(rowChangeCause(prev, { entries: ["a", "b"], pending: ["p1"] }, false)).toBe("new-row");
  });

  it("is new-row for a new transcript row", () => {
    expect(rowChangeCause(prev, { entries: ["a", "b", "c"], pending: [] }, false)).toBe("new-row");
  });

  it("is new-row when the window shifts: the oldest entry drops and one new entry arrives", () => {
    expect(
      rowChangeCause({ entries: ["a", "b", "c"], pending: [] }, { entries: ["b", "c", "d"], pending: [] }, false)
    ).toBe("new-row");
  });

  it("is replaced when a waiting row becomes its own transcript row (the manager's ruling: not a new message)", () => {
    const waiting = { entries: ["a"], pending: ["p1"] };
    expect(rowChangeCause(waiting, { entries: ["a", "u1"], pending: [] }, false)).toBe("replaced");
  });

  it("is new-row when a replacement comes with a new manager row in the same load", () => {
    expect(
      rowChangeCause({ entries: ["a"], pending: ["p1"] }, { entries: ["a", "u1", "m1"], pending: [] }, false)
    ).toBe("new-row");
  });

  it("is replaced for a waiting row matched with nothing else changed", () => {
    expect(rowChangeCause({ entries: ["a"], pending: ["p1"] }, { entries: ["a"], pending: [] }, false)).toBe(
      "replaced"
    );
  });

  it("is replaced for identical rows, and for rows dropped from the window with nothing new", () => {
    expect(rowChangeCause(prev, { entries: ["a", "b"], pending: [] }, false)).toBe("replaced");
    expect(rowChangeCause({ entries: ["a", "b", "c"], pending: [] }, { entries: ["b", "c"], pending: [] }, false)).toBe(
      "replaced"
    );
  });

  it("ties a waiting row to its transcript row through unmatchedPendingReplies (the route's pending ids)", () => {
    const sentAt = "2026-12-27T10:00:00.000Z";
    const pending: PendingReply[] = [{ id: "p1", text: "go on", state: "waiting", sentAt }];
    const row: ManagerConversationEntry = { kind: "user", id: "u1", text: "go on", at: "2026-12-27T10:00:05.000Z" };
    const before = { entries: ["a"], pending: unmatchedPendingReplies([], pending).map((p) => p.id) };
    const after = { entries: ["a", row.id], pending: unmatchedPendingReplies([row], pending).map((p) => p.id) };
    expect(rowChangeCause(before, after, false)).toBe("replaced");
  });
});

describe("scrollAfterChange (440)", () => {
  it("always goes to the bottom on open and on the user's own send", () => {
    expect(scrollAfterChange("open", false)).toBe("bottom");
    expect(scrollAfterChange("own-send", false)).toBe("bottom");
  });

  it("follows a new row only from the bottom, otherwise keeps the position and flags it", () => {
    expect(scrollAfterChange("new-row", true)).toBe("bottom");
    expect(scrollAfterChange("new-row", false)).toBe("keep-and-flag");
  });

  it("never raises the button for the working row or a replaced row", () => {
    expect(scrollAfterChange("working-row", false)).toBe("keep");
    expect(scrollAfterChange("working-row", true)).toBe("bottom");
    expect(scrollAfterChange("replaced", false)).toBe("keep");
    expect(scrollAfterChange("replaced", true)).toBe("bottom");
  });
});

describe("pickNoticeAfterLoad (440, 436 reload)", () => {
  type P = { id: string; pinnedQuestion: { id: string } | null };
  const q = (id: string): { id: string } => ({ id });
  const refusedOn: P = { id: "A", pinnedQuestion: q("q1") };
  const notice = { message: "Try again.", refusedOn };

  it("is null with no notice, and the same page object leaves the notice as it is", () => {
    expect(pickNoticeAfterLoad<P>(null, refusedOn)).toBeNull();
    expect(pickNoticeAfterLoad(notice, refusedOn)).toBe(notice);
  });

  it("keeps the sentence when the reload replaces the question, and across later loads of the new question", () => {
    const reload: P = { id: "B", pinnedQuestion: q("q2") };
    const kept = pickNoticeAfterLoad(notice, reload);
    expect(kept).toEqual({ message: "Try again.", refusedOn, questionId: "q2" });
    expect(pickNoticeAfterLoad(kept, { id: "C", pinnedQuestion: q("q2") })).toBe(kept);
  });

  it("keeps the sentence when the reload removes the question, and while none is open", () => {
    const reload: P = { id: "B", pinnedQuestion: null };
    const kept = pickNoticeAfterLoad(notice, reload);
    expect(kept).toEqual({ message: "Try again.", refusedOn, questionId: null });
    expect(pickNoticeAfterLoad(kept, { id: "C", pinnedQuestion: null })).toBe(kept);
  });

  it("clears the sentence when a later load shows a different question than the reload's", () => {
    const kept = pickNoticeAfterLoad(notice, { id: "B", pinnedQuestion: q("q1") });
    expect(pickNoticeAfterLoad(kept, { id: "C", pinnedQuestion: q("q2") })).toBeNull();
  });

  it("clears the sentence when the question disappears after the reload kept it", () => {
    const kept = pickNoticeAfterLoad(notice, { id: "B", pinnedQuestion: q("q1") });
    expect(pickNoticeAfterLoad(kept, { id: "C", pinnedQuestion: null })).toBeNull();
  });

  it("clears the sentence when a question appears after a reload that removed the one picked", () => {
    const kept = pickNoticeAfterLoad(notice, { id: "B", pinnedQuestion: null });
    expect(pickNoticeAfterLoad(kept, { id: "C", pinnedQuestion: q("q3") })).toBeNull();
  });
});

describe("replyBoxArrowTarget (440)", () => {
  const box = { text: "", completionListOpen: false, optionsShown: true };

  it("sends Down to the first option and Up to the last from an empty box with options shown", () => {
    expect(replyBoxArrowTarget(key("ArrowDown"), box)).toBe("first");
    expect(replyBoxArrowTarget(key("ArrowUp"), box)).toBe("last");
  });

  it("keeps the arrows in the box when it holds any text, whitespace included", () => {
    expect(replyBoxArrowTarget(key("ArrowDown"), { ...box, text: "yes" })).toBeNull();
    expect(replyBoxArrowTarget(key("ArrowUp"), { ...box, text: " " })).toBeNull();
    expect(replyBoxArrowTarget(key("ArrowDown"), { ...box, text: "\n" })).toBeNull();
  });

  it("keeps the arrows for the completion list while it is open", () => {
    expect(replyBoxArrowTarget(key("ArrowDown"), { ...box, completionListOpen: true })).toBeNull();
    expect(replyBoxArrowTarget(key("ArrowUp"), { ...box, completionListOpen: true })).toBeNull();
  });

  it("does nothing with no options shown", () => {
    expect(replyBoxArrowTarget(key("ArrowDown"), { ...box, optionsShown: false })).toBeNull();
  });

  it("ignores a modifier or Shift with the arrow", () => {
    for (const mods of [{ shiftKey: true }, { ctrlKey: true }, { altKey: true }, { metaKey: true }]) {
      expect(replyBoxArrowTarget(key("ArrowDown", mods), box)).toBeNull();
      expect(replyBoxArrowTarget(key("ArrowUp", mods), box)).toBeNull();
    }
  });

  it("ignores every other key", () => {
    for (const k of ["Enter", "Tab", "a", "ArrowLeft", "ArrowRight", "Escape"]) {
      expect(replyBoxArrowTarget(key(k), box)).toBeNull();
    }
  });
});

describe("optionListKey (440)", () => {
  it("moves the highlight one option with Up and Down, stopping at both ends", () => {
    expect(optionListKey(opts, 1, key("ArrowDown"))).toEqual({ kind: "move", to: 2 });
    expect(optionListKey(opts, 1, key("ArrowUp"))).toEqual({ kind: "move", to: 1 });
    expect(optionListKey(opts, 3, key("ArrowDown"))).toEqual({ kind: "move", to: 3 });
  });

  it("moves the highlight with Tab and Shift+Tab inside the list", () => {
    expect(optionListKey(opts, 1, key("Tab"))).toEqual({ kind: "move", to: 2 });
    expect(optionListKey(opts, 2, key("Tab"))).toEqual({ kind: "move", to: 3 });
    expect(optionListKey(opts, 3, key("Tab", { shiftKey: true }))).toEqual({ kind: "move", to: 2 });
    expect(optionListKey(opts, 2, key("Tab", { shiftKey: true }))).toEqual({ kind: "move", to: 1 });
  });

  it("leaves the list on Tab from the last option and on Shift+Tab from the first, never trapping focus", () => {
    expect(optionListKey(opts, 3, key("Tab"))).toEqual({ kind: "leave" });
    expect(optionListKey(opts, 1, key("Tab", { shiftKey: true }))).toEqual({ kind: "leave" });
    // A single option: both directions leave.
    const one = [opts[0]];
    expect(optionListKey(one, 1, key("Tab"))).toEqual({ kind: "leave" });
    expect(optionListKey(one, 1, key("Tab", { shiftKey: true }))).toEqual({ kind: "leave" });
  });

  it("picks the highlighted option on Enter, and nothing on Shift+Enter", () => {
    expect(optionListKey(opts, 2, key("Enter"))).toEqual({ kind: "pick" });
    expect(optionListKey(opts, 2, key("Enter", { shiftKey: true }))).toEqual({ kind: "none" });
  });

  it("returns to the reply box on Escape without picking", () => {
    expect(optionListKey(opts, 2, key("Escape"))).toEqual({ kind: "escape" });
  });

  it("does nothing with a modifier, with no options, or on other keys", () => {
    expect(optionListKey(opts, 1, key("ArrowDown", { ctrlKey: true }))).toEqual({ kind: "none" });
    expect(optionListKey(opts, 1, key("Tab", { altKey: true }))).toEqual({ kind: "none" });
    expect(optionListKey(opts, 1, key("Enter", { metaKey: true }))).toEqual({ kind: "none" });
    expect(optionListKey([], null, key("Tab"))).toEqual({ kind: "none" });
    expect(optionListKey([], null, key("Enter"))).toEqual({ kind: "none" });
    expect(optionListKey(opts, 1, key("a"))).toEqual({ kind: "none" });
  });

  it("takes its one-step moves from moveOptionHighlight: Tab and Shift+Tab match Down and Up at every highlight", () => {
    for (const highlight of [1, 2, 3, 9, null]) {
      const down = moveOptionHighlight(opts, highlight, "ArrowDown");
      const up = moveOptionHighlight(opts, highlight, "ArrowUp");
      expect(optionListKey(opts, highlight, key("ArrowDown"))).toEqual({ kind: "move", to: down });
      expect(optionListKey(opts, highlight, key("ArrowUp"))).toEqual({ kind: "move", to: up });
      if (highlight === 2) {
        expect(optionListKey(opts, highlight, key("Tab"))).toEqual({ kind: "move", to: down });
        expect(optionListKey(opts, highlight, key("Tab", { shiftKey: true }))).toEqual({ kind: "move", to: up });
      }
    }
  });

  it("measures from the first option when the highlight is a stale number", () => {
    expect(optionListKey(opts, 9, key("Tab"))).toEqual({ kind: "move", to: 2 });
  });
});

describe("optionOnEntry (440)", () => {
  it("starts on the first option when entered forward, the last when entered backward", () => {
    expect(optionOnEntry(opts, null, "first")).toBe(1);
    expect(optionOnEntry(opts, null, "last")).toBe(3);
  });

  it("keeps the current highlight when the direction is unknown, and falls back to the first for a stale one", () => {
    expect(optionOnEntry(opts, 2, null)).toBe(2);
    expect(optionOnEntry(opts, 9, null)).toBe(1);
    expect(optionOnEntry(opts, null, null)).toBe(1);
  });

  it("is null with no options", () => {
    expect(optionOnEntry([], null, "first")).toBeNull();
    expect(optionOnEntry([], null, null)).toBeNull();
  });
});

describe("option keys hint and pick gate (440)", () => {
  it("names the keys in the hint", () => {
    expect(OPTION_KEYS_HINT).toMatch(/Up or Down/);
    expect(OPTION_KEYS_HINT).toMatch(/Tab/);
    expect(OPTION_KEYS_HINT).toMatch(/Enter/);
    expect(OPTION_KEYS_HINT).toMatch(/Esc/);
  });

  it("a disabled list never takes a pick, so Enter from the keyboard sends nothing while the manager works", () => {
    // The list still reports 'pick' on Enter; the pick path refuses it through canPickOption.
    expect(optionListKey(opts, 1, key("Enter")).kind).toBe("pick");
    expect(canPickOption(page({ state: "working", canPickOption: false }), false)).toBe(false);
    expect(canPickOption(page({ state: "blocked", canPickOption: false }), false)).toBe(false);
    expect(canPickOption(page({ state: "waiting", canPickOption: true }), true)).toBe(false);
    expect(canPickOption(page({ state: "waiting", canPickOption: true }), false)).toBe(true);
  });
});
