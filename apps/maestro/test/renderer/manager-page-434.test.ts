// `434`: the pinned question's display helpers (renderer/src/utils/manager-page.ts). Plain functions over
// ManagerPage values: node unit project, no jsdom, no IPC, no live herdr or Claude session.

import { describe, it, expect } from "vitest";

import type { ManagerConversationEntry, ManagerPage, ManagerPinnedQuestion } from "../../src/shared/ipc";
import {
  QUESTION_INFO_CLASSES,
  QUESTION_OPTION_SELECTED_CLASS,
  conversationEntryText,
  isPinnedQuestionEntry,
  pinnedQuestionTextAboveBox,
} from "../../src/renderer/src/utils/manager-page";

const TEXT =
  "Which branch should I use?\n1. main\n2. feature branch\n   (keep it short)\nReply with a number to pick one.";
const DISPLAY = "Which branch should I use?\nReply with a number to pick one.";

function pinned(over: Partial<ManagerPinnedQuestion> = {}): ManagerPinnedQuestion {
  return {
    id: "m-7",
    text: TEXT,
    options: [
      { number: 1, text: "main", reply: "1. main" },
      { number: 2, text: "feature branch (keep it short)", reply: "2. feature branch (keep it short)" },
    ],
    displayText: DISPLAY,
    ...over,
  };
}

function entry(id: string, text = `text of ${id}`): ManagerConversationEntry {
  return { id, kind: "manager", text, at: "2026-12-29T10:00:00.000Z" } as ManagerConversationEntry;
}

function page(over: Partial<ManagerPage> = {}): Pick<ManagerPage, "entries" | "pinnedQuestion"> {
  return { entries: [], pinnedQuestion: null, ...over };
}

describe("conversationEntryText (434)", () => {
  it("pinned with options: the pinned message shows its display text, without the option lines", () => {
    const q = pinned();
    expect(conversationEntryText({ id: "m-7", text: TEXT }, q)).toBe(DISPLAY);
    expect(conversationEntryText({ id: "m-7", text: TEXT }, q)).not.toMatch(/1\. main/);
    expect(conversationEntryText({ id: "m-7", text: TEXT }, q)).toMatch(/Reply with a number/);
  });

  it("pinned without options: the pinned message keeps its full text", () => {
    const q = pinned({ options: [], displayText: TEXT });
    expect(conversationEntryText({ id: "m-7", text: TEXT }, q)).toBe(TEXT);
  });

  it("no longer pinned (answered, pinned null): the message shows its full text, options included", () => {
    expect(conversationEntryText({ id: "m-7", text: TEXT }, null)).toBe(TEXT);
  });

  it("other messages are shown as before, even when a question is pinned", () => {
    expect(conversationEntryText({ id: "m-3", text: "older text" }, pinned())).toBe("older text");
  });

  it("a different id than the pinned one keeps the full text", () => {
    expect(conversationEntryText({ id: "m-8", text: TEXT }, pinned())).toBe(TEXT);
  });
});

describe("isPinnedQuestionEntry (434)", () => {
  it("matches only the pinned message's id, and never when nothing is pinned", () => {
    expect(isPinnedQuestionEntry({ id: "m-7" }, pinned())).toBe(true);
    expect(isPinnedQuestionEntry({ id: "m-3" }, pinned())).toBe(false);
    expect(isPinnedQuestionEntry({ id: "m-7" }, null)).toBe(false);
  });
});

describe("pinnedQuestionTextAboveBox (434)", () => {
  it("is null when the question's message is among the entries (the conversation shows it)", () => {
    expect(
      pinnedQuestionTextAboveBox(page({ entries: [entry("m-3"), entry("m-7")], pinnedQuestion: pinned() }))
    ).toBeNull();
  });

  it("is null when nothing is pinned", () => {
    expect(pinnedQuestionTextAboveBox(page({ entries: [entry("m-3")] }))).toBeNull();
  });

  it("shows the display text when the message was cut from the entries and it has options", () => {
    expect(pinnedQuestionTextAboveBox(page({ entries: [entry("m-3")], pinnedQuestion: pinned() }))).toBe(DISPLAY);
  });

  it("shows the full text when the message was cut from the entries and it has no options", () => {
    const q = pinned({ options: [], displayText: TEXT });
    expect(pinnedQuestionTextAboveBox(page({ entries: [], pinnedQuestion: q }))).toBe(TEXT);
  });

  it("is null for a pinned question with no options while its message is in the entries", () => {
    const q = pinned({ options: [], displayText: TEXT });
    expect(pinnedQuestionTextAboveBox(page({ entries: [entry("m-7", TEXT)], pinnedQuestion: q }))).toBeNull();
  });
});

describe("QUESTION_INFO_CLASSES (434)", () => {
  it("uses the primary info tokens and never amber or a warning colour", () => {
    expect(QUESTION_INFO_CLASSES).toBe("border-maestro-primary bg-maestro-primary-subtle");
    expect(QUESTION_INFO_CLASSES).not.toMatch(/amber|warning|yellow|orange|red/);
  });

  it("the selected-option class differs from every class of the section background", () => {
    const background = QUESTION_INFO_CLASSES.split(" ");
    expect(QUESTION_OPTION_SELECTED_CLASS).not.toBe("");
    expect(background).not.toContain(QUESTION_OPTION_SELECTED_CLASS);
    expect(QUESTION_OPTION_SELECTED_CLASS).not.toBe(QUESTION_INFO_CLASSES);
  });
});
