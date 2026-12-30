// `436`: the manager page's renderer side of the open-question and menu rules (renderer/src/utils/manager-page.ts).
// Plain functions over ManagerPage values as main builds them: node unit project, no jsdom, no IPC, no live herdr.
// The refusal sentences are main's own (core/manager-page.ts), copied here so a change to them shows in this test.

import { describe, it, expect } from "vitest";

import type { ManagerConversationEntry, ManagerPage, ManagerPinnedQuestion } from "../../src/shared/ipc";
import {
  canPickOption,
  canSendReply,
  conversationEntryText,
  hintFromRefusal,
  isPinnedQuestionEntry,
  pickHint,
  pickOutcome,
  pinnedOptions,
  pinnedQuestionTextAboveBox,
  replyOutcome,
} from "../../src/renderer/src/utils/manager-page";

const STATUS_UNKNOWN = "herdr does not say whether the manager is waiting. Nothing was sent: answer in herdr.";
const PENDING_MENU = "The manager is asking through a menu. Nothing was sent: answer it in herdr.";
const MENU_OPEN = "A menu is open in the manager's pane. Nothing was sent: answer it in herdr.";
const SCREEN_UNCLEAR =
  "The page cannot tell whether a menu is open in the manager's pane. Nothing was sent: answer in herdr.";
const SCREEN_UNREAD = "The manager's screen could not be read. Nothing was sent: answer in herdr.";
const PANE_CHANGED =
  "The manager's pane changed while the reply was checked. Nothing was sent: check the page and send again.";
const QUESTION_NOT_READ =
  "The manager's transcript did not show this question just now. Nothing was sent: try again in a moment.";

function page(over: Partial<ManagerPage> = {}): ManagerPage {
  return {
    key: "/r#billing",
    kind: "epic",
    slug: "billing",
    projectName: "alpha",
    projectRoot: "/r",
    herdr: "ok",
    live: true,
    paneId: "w1:p1",
    state: "waiting",
    needsPerson: false,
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
  } as ManagerPage;
}

const EARLIER: ManagerPinnedQuestion = {
  id: "m-3",
  text: "[maestro-question] Which branch?\n1. main\n2. feature",
  options: [
    { number: 1, text: "main", reply: "1. main" },
    { number: 2, text: "feature", reply: "2. feature" },
  ],
  displayText: "[maestro-question] Which branch?",
};
const NEWER_NO_OPTIONS: ManagerPinnedQuestion = {
  id: "m-9",
  text: "[maestro-question] What should the release note say?",
  options: [],
  displayText: "[maestro-question] What should the release note say?",
};

function managerEntry(id: string, text: string): ManagerConversationEntry {
  return { kind: "manager", id, text, question: true };
}

describe("options disabled by main's pick rule (436)", () => {
  it("an unknown herdr status: the options are disabled and the hint says herdr does not say it waits", () => {
    const p = page({
      state: "waiting",
      canPickOption: false,
      pickBlockedReason: STATUS_UNKNOWN,
      pinnedQuestion: EARLIER,
    });
    expect(canPickOption(p, false)).toBe(false);
    expect(pinnedOptions(p)).toHaveLength(2); // still shown, only disabled
    expect(pickHint(p)).toBe("herdr does not say whether the manager is waiting. Answer in herdr.");
    // A typed reply still goes (main checks the screen at send time).
    expect(canSendReply(p, "go on", false)).toBe(true);
  });

  it("a menu waiting in the transcript: the options are disabled and the hint says to answer it in herdr", () => {
    const p = page({ canPickOption: false, pickBlockedReason: PENDING_MENU, pinnedQuestion: EARLIER });
    expect(canPickOption(p, false)).toBe(false);
    expect(pickHint(p)).toBe("The manager is asking through a menu. Answer it in herdr.");
  });

  it("while the manager works the question and its options stay, disabled", () => {
    const p = page({ state: "working", canPickOption: false, pickBlockedReason: "x", pinnedQuestion: EARLIER });
    expect(pinnedOptions(p).map((o) => o.number)).toEqual([1, 2]);
    expect(canPickOption(p, false)).toBe(false);
    expect(pickHint(p)).toBe("The manager is working: pick an option once it has finished its turn.");
  });

  it("a waiting manager with no reason from main falls back to the general hint", () => {
    expect(pickHint(page({ canPickOption: false, pickBlockedReason: null }))).toBe(
      "The options can't be picked right now."
    );
    expect(pickHint(page({ canPickOption: false, pickBlockedReason: "Nothing was sent." }))).toBe(
      "The options can't be picked right now."
    );
  });

  it("hintFromRefusal drops 'Nothing was sent', capitalises the next sentence and keeps herdr lower case", () => {
    for (const m of [STATUS_UNKNOWN, PENDING_MENU, MENU_OPEN, SCREEN_UNCLEAR, SCREEN_UNREAD, QUESTION_NOT_READ]) {
      const hint = hintFromRefusal(m);
      expect(hint).not.toMatch(/Nothing was sent/);
      expect(hint).not.toMatch(/\. [a-z]/);
    }
    expect(hintFromRefusal(STATUS_UNKNOWN).startsWith("herdr")).toBe(true);
    expect(hintFromRefusal("Nothing was sent.")).toBe("");
  });
});

describe("a newer question with no options never shows an earlier question's options (436)", () => {
  it("the pick list is the pinned question's own: none for the newer one", () => {
    expect(pinnedOptions(page({ pinnedQuestion: EARLIER }))).toEqual(EARLIER.options);
    expect(pinnedOptions(page({ pinnedQuestion: NEWER_NO_OPTIONS }))).toEqual([]);
    expect(pinnedOptions(page({ pinnedQuestion: null }))).toEqual([]);
  });

  it("the earlier question's message shows its full text, options included, and is not styled as pinned", () => {
    const earlier = managerEntry("m-3", EARLIER.text);
    const newer = managerEntry("m-9", NEWER_NO_OPTIONS.text);
    expect(conversationEntryText(earlier, NEWER_NO_OPTIONS)).toBe(EARLIER.text);
    expect(isPinnedQuestionEntry(earlier, NEWER_NO_OPTIONS)).toBe(false);
    expect(conversationEntryText(newer, NEWER_NO_OPTIONS)).toBe(NEWER_NO_OPTIONS.text);
    expect(isPinnedQuestionEntry(newer, NEWER_NO_OPTIONS)).toBe(true);
    // Its message is on screen, so nothing sits above the box: no text and no options.
    expect(
      pinnedQuestionTextAboveBox(page({ entries: [earlier, newer], pinnedQuestion: NEWER_NO_OPTIONS }))
    ).toBeNull();
  });
});

describe("a question kept from the session's memory (436 A2)", () => {
  it("absent from an older read's entries: its text shows above the box, so it never disappears", () => {
    const older = page({ entries: [managerEntry("m-3", EARLIER.text)], pinnedQuestion: NEWER_NO_OPTIONS });
    expect(pinnedQuestionTextAboveBox(older)).toBe(NEWER_NO_OPTIONS.text);
    const withOptions = page({ entries: [], pinnedQuestion: EARLIER });
    expect(pinnedQuestionTextAboveBox(withOptions)).toBe(EARLIER.displayText);
    expect(pinnedOptions(withOptions)).toEqual(EARLIER.options);
  });
});

describe("refused replies and picks show main's sentence (436)", () => {
  it("a reply refused for a menu, an unclear or unread screen, or a changed pane keeps the draft with the sentence", () => {
    const cases: ["menu" | "changed", string][] = [
      ["menu", MENU_OPEN],
      ["menu", SCREEN_UNCLEAR],
      ["menu", SCREEN_UNREAD],
      ["changed", PANE_CHANGED],
    ];
    for (const [reason, message] of cases) {
      expect(replyOutcome({ ok: false, reason, message })).toEqual({ sent: false, message });
    }
  });

  it("a pick refused for a menu, an unknown status or a question the fresh read did not show", () => {
    const cases: ["menu" | "status-unknown" | "changed", string][] = [
      ["menu", PENDING_MENU],
      ["menu", MENU_OPEN],
      ["status-unknown", STATUS_UNKNOWN],
      ["changed", QUESTION_NOT_READ],
    ];
    for (const [reason, message] of cases) {
      expect(pickOutcome({ ok: false, reason, message })).toEqual({ sent: false, message });
    }
  });

  it("a reply sent after the manager moved from waiting to working carries the fresh state", () => {
    const sentAt = "2026-12-29T10:00:00.000Z";
    expect(replyOutcome({ ok: true, state: "working", sentAt })).toEqual({ sent: true, state: "working", sentAt });
  });
});
