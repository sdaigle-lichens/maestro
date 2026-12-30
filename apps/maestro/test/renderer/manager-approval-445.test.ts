// `445`: the manager page and rail say the manager needs the person when an approval menu is recognised under herdr's
// `idle` or `done` (`needsPerson`, `approvalPending`): the page's state label, the menu card, the reply hint and
// the rail's tooltip line. Plain functions over ManagerPage and ManagerAvatar values, node unit project.

import { describe, it, expect } from "vitest";

import type { ManagerAvatar, ManagerMenu, ManagerPage } from "../../src/shared/ipc";
import {
  APPROVAL_MENU_HINT,
  APPROVAL_STATE_LABEL,
  approvalWaiting,
  managerStateLabel,
  menuCard,
  notRunningPage,
  replyHint,
} from "../../src/renderer/src/utils/manager-page";
import { avatarTooltipLines } from "../../src/renderer/src/utils/managers";

const SCREEN = "│ ❯ 1. Approve │\n│   2. Reject │";
const APPROVAL: ManagerMenu = {
  kind: "approval",
  task: "441-the-manager-page-shows-the-messages-you-sent-while-the-manager-was-working.md",
  stop: "merge",
  question: "[approval-escalation:441-task.md:merge] Approve the merge?",
  reviewFile: null,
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
    state: "waiting",
    canReply: false,
    needsPerson: true,
    replyBlockedReason: "The manager is waiting on an approval menu.",
    entries: [],
    omittedEntries: 0,
    pinnedQuestion: null,
    screen: SCREEN,
    plainQuestionsOff: false,
    menu: APPROVAL,
    ...over,
  } as ManagerPage;
}

function avatar(over: Partial<ManagerAvatar> = {}): ManagerAvatar {
  return {
    key: "/r#billing",
    kind: "epic",
    slug: "billing",
    sessionName: null,
    tasks: [],
    projectName: "alpha",
    projectRoot: "/r",
    paneId: "w1:p1",
    initials: "BI",
    color: "#9333ea",
    state: "waiting",
    needsYou: false,
    approvalPending: false,
    unread: false,
    rerunSetManager: false,
    ...over,
  } as ManagerAvatar;
}

describe("445: the page's state label", () => {
  it("says it needs the person for a recognised approval under idle or done", () => {
    expect(managerStateLabel(page({ state: "waiting", needsPerson: true }))).toBe(APPROVAL_STATE_LABEL);
  });

  it("keeps Waiting for you for a waiting manager with no menu, and the other labels as they were", () => {
    expect(managerStateLabel(page({ state: "waiting", needsPerson: false, menu: null, screen: null }))).toBe(
      "Waiting for you"
    );
    expect(managerStateLabel(page({ state: "blocked", needsPerson: true }))).toBe("Blocked");
    expect(managerStateLabel(page({ state: "working", needsPerson: false }))).toBe("Working");
    expect(managerStateLabel(page({ live: false, state: null, needsPerson: false }))).toBe("Not running in herdr");
  });

  it("notRunningPage clears needsPerson", () => {
    expect(notRunningPage(page({ needsPerson: true })).needsPerson).toBe(false);
  });
});

describe("445: the menu card and the reply hint under idle or done", () => {
  it("shows the approval card for a recognised approval on a waiting manager", () => {
    expect(menuCard(page())).toEqual({ menu: APPROVAL, screen: SCREEN });
    expect(approvalWaiting(page())).toBe(true);
  });

  it("shows no card for a permission prompt on a waiting manager, nor without the person's need", () => {
    expect(menuCard(page({ menu: PERMISSION }))).toBeNull();
    expect(menuCard(page({ needsPerson: false }))).toBeNull();
    expect(menuCard(page({ screen: null }))).toBeNull();
    expect(approvalWaiting(page({ live: false }))).toBe(false);
  });

  it("still shows the permission card for a blocked manager", () => {
    expect(menuCard(page({ state: "blocked", menu: PERMISSION }))).toEqual({ menu: PERMISSION, screen: SCREEN });
  });

  it("the reply box's hint points at the buttons, and a reply that can be typed has no hint", () => {
    expect(replyHint(page({ canReply: false }))).toBe(APPROVAL_MENU_HINT);
    expect(replyHint(page({ canReply: true, needsPerson: true }))).toBeNull();
  });
});

describe("445: the rail's tooltip line", () => {
  it("names the transcript as the source of an approval under idle or done", () => {
    expect(avatarTooltipLines(avatar({ needsYou: true, approvalPending: true }))).toContain(
      "Needs you: an approval is waiting (from the transcript)"
    );
  });

  it("keeps the blocked line first, and the question line for a question that is not an approval", () => {
    expect(avatarTooltipLines(avatar({ state: "blocked", needsYou: true, approvalPending: true }))).toContain(
      "Needs you: blocked"
    );
    expect(avatarTooltipLines(avatar({ needsYou: true, approvalPending: false }))).toContain(
      "Needs you: a question is waiting for your answer"
    );
  });

  it("shows no needs-you line for a working manager with a pending approval and needsYou false", () => {
    const lines = avatarTooltipLines(avatar({ state: "working", needsYou: false, approvalPending: true }));
    expect(lines.some((l) => l.startsWith("Needs you"))).toBe(false);
  });
});
