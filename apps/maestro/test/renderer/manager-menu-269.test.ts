// `269`: the pure helpers behind the manager page's menu card (renderer/src/utils/manager-page.ts). Plain functions
// over ManagerPage and ManagerAnswerResult values: no jsdom, no IPC, node unit project.

import { describe, it, expect } from "vitest";

import type { ManagerAnswerResult, ManagerMenu, ManagerOpenReviewResult, ManagerPage } from "../../src/shared/ipc";
import {
  MENU_BUTTON_LABELS,
  answerOutcome,
  canAnswerMenu,
  menuCard,
  menuHeading,
  openReviewOutcome,
} from "../../src/renderer/src/utils/manager-page";

const SCREEN = "│ ❯ 1. Approve │\n│   2. Reject │";

const APPROVAL: ManagerMenu = {
  kind: "approval",
  task: "269-the-manager-page.md",
  stop: "human review",
  question: "[approval-escalation:269-the-manager-page.md:human-review] Approve?",
  reviewFile: "/work/proj-task-269/.claude/maestro-tasks/269-the-manager-page.review.md",
  buttons: ["approve", "reject"],
};

const PERMISSION: ManagerMenu = { kind: "permission", tool: "Bash", buttons: ["allow", "deny"] };

function page(over: Partial<ManagerPage> = {}): ManagerPage {
  return {
    key: "/r#billing",
    slug: "billing",
    projectName: "alpha",
    projectRoot: "/r",
    herdr: "ok",
    live: true,
    paneId: "w1:p1",
    state: "blocked",
    canReply: false,
    needsPerson: false,
    replyBlockedReason: "The manager is blocked on a prompt in herdr.",
    entries: [],
    omittedEntries: 0,
    pinnedQuestion: null,
    screen: SCREEN,
    plainQuestionsOff: false,
    menu: APPROVAL,
    ...over,
  };
}

describe("menuCard (269): when the page shows buttons", () => {
  it("is the menu and its screen for a blocked manager with a recognised menu", () => {
    expect(menuCard(page())).toEqual({ menu: APPROVAL, screen: SCREEN });
  });

  it("is the permission menu too", () => {
    expect(menuCard(page({ menu: PERMISSION }))).toEqual({ menu: PERMISSION, screen: SCREEN });
  });

  it("is null when the menu is unrecognised (no buttons, read-only screen stays)", () => {
    expect(menuCard(page({ menu: null }))).toBeNull();
  });

  it("is null when the manager is not blocked, even with a menu set", () => {
    expect(menuCard(page({ state: "waiting" }))).toBeNull();
    expect(menuCard(page({ state: "working" }))).toBeNull();
    expect(menuCard(page({ state: null, live: false }))).toBeNull();
  });

  it("is null when the screen was not read, since an answer is checked against it", () => {
    expect(menuCard(page({ screen: null }))).toBeNull();
  });
});

describe("canAnswerMenu (269): whether a button is usable", () => {
  it("is true for a card with no answer in flight", () => {
    expect(canAnswerMenu(page(), false)).toBe(true);
  });

  it("is false while a send is in flight", () => {
    expect(canAnswerMenu(page(), true)).toBe(false);
  });

  it("is false with no page", () => {
    expect(canAnswerMenu(null, false)).toBe(false);
  });

  it("is false with no card (unrecognised menu or not blocked)", () => {
    expect(canAnswerMenu(page({ menu: null }), false)).toBe(false);
    expect(canAnswerMenu(page({ state: "idle" }), false)).toBe(false);
  });
});

describe("MENU_BUTTON_LABELS and menuHeading (269)", () => {
  it("labels each button as the page shows it", () => {
    expect(MENU_BUTTON_LABELS).toEqual({ approve: "Approve", reject: "Reject", allow: "Allow once", deny: "Deny" });
  });

  it("names the task and its stop for an approval", () => {
    expect(menuHeading(APPROVAL)).toBe("Approval asked for task 269-the-manager-page.md (human review)");
  });

  it("omits the stop when the marker gave none", () => {
    expect(menuHeading({ ...APPROVAL, stop: "" })).toBe("Approval asked for task 269-the-manager-page.md");
  });

  it("names the tool for a permission prompt", () => {
    expect(menuHeading(PERMISSION)).toBe("Permission asked to use Bash");
  });
});

describe("answerOutcome (269): what the page says after a button", () => {
  it("names the pressed button when herdr pressed the keys", () => {
    expect(answerOutcome({ ok: true, kind: "approval", button: "approve" })).toEqual({
      pressed: true,
      message: "Approve was pressed in herdr.",
    });
    expect(answerOutcome({ ok: true, kind: "permission", button: "allow" })).toEqual({
      pressed: true,
      message: "Allow once was pressed in herdr.",
    });
  });

  it("shows main's sentence for a refusal, unchanged", () => {
    const refused: ManagerAnswerResult = {
      ok: false,
      reason: "changed",
      message: "The manager's screen changed since the page read it. Nothing was sent: check the new screen.",
    };
    expect(answerOutcome(refused)).toEqual({ pressed: false, message: refused.message });
  });

  it("shows the failed call's error with 'Nothing was sent'", () => {
    expect(answerOutcome({ ok: false, error: "ipc timeout" })).toEqual({
      pressed: false,
      message: "Nothing was sent: ipc timeout",
    });
  });
});

describe("openReviewOutcome (269): the line after Open review file", () => {
  it("is null when the file opened", () => {
    const ok: ManagerOpenReviewResult = { ok: true, path: "/x/269.review.md" };
    expect(openReviewOutcome(ok)).toBeNull();
  });

  it("shows main's message for a refusal (no review file)", () => {
    const none: ManagerOpenReviewResult = {
      ok: false,
      reason: "none",
      message: "No review file of 269-the-manager-page.md was found.",
    };
    expect(openReviewOutcome(none)).toBe("No review file of 269-the-manager-page.md was found.");
  });

  it("says it could not open the file on an IPC error", () => {
    expect(openReviewOutcome({ ok: false, error: "no handler" })).toBe("Could not open the review file: no handler");
  });
});
