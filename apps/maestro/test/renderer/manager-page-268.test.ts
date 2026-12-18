// `268`: the pure helpers behind the manager page (renderer/src/utils/manager-page.ts). Plain functions over
// ManagerPage and ManagerReplyResult values: no jsdom, no IPC, node unit project.

import { describe, it, expect } from "vitest";

import type { ManagerPage } from "../../src/shared/ipc";
import {
  canSendReply,
  managerStateLabel,
  replyOutcome,
  toolActivitySummary,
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
  it("clears the draft only on a sent reply", () => {
    expect(replyOutcome({ ok: true })).toEqual({ sent: true });
  });

  it("shows main's refusal sentence as given", () => {
    const message = "The manager is working. Nothing was sent: wait until it is waiting.";
    expect(replyOutcome({ ok: false, reason: "working", message })).toEqual({ sent: false, message });
  });

  it("reads a failed IPC call as nothing sent", () => {
    expect(replyOutcome({ ok: false, error: "boom" })).toEqual({ sent: false, message: "Nothing was sent: boom" });
  });
});

describe("canSendReply (268)", () => {
  it("needs a page that can reply, text that is not blank, and no send in flight", () => {
    expect(canSendReply(page(), "yes", false)).toBe(true);
    expect(canSendReply(null, "yes", false)).toBe(false);
    expect(canSendReply(page({ canReply: false, state: "working" }), "yes", false)).toBe(false);
    expect(canSendReply(page(), "  \n", false)).toBe(false);
    expect(canSendReply(page(), "yes", true)).toBe(false);
  });
});
