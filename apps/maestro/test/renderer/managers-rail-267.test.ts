// `267`: the pure helpers behind the managers rail (renderer/src/utils/managers.ts). No jsdom: they are plain
// functions over ManagerAvatar and ManagerStartLine values, so they run in the node unit project.

import { describe, it, expect } from "vitest";

import { MANAGER_PALETTE } from "../../src/core/managers.js";
import type { ManagerAvatar, ManagerStartLine } from "../../src/shared/ipc";
import { avatarTooltipLines, readableTextOn, startLineToasts } from "../../src/renderer/src/utils/managers";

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
    state: "working",
    needsYou: false,
    approvalPending: false,
    unread: false,
    rerunSetManager: false,
    ...over,
  };
}

describe("readableTextOn (267)", () => {
  it("puts dark text on a light colour and white text on a dark one", () => {
    expect(readableTextOn("#ffffff")).toBe("#111827");
    expect(readableTextOn("#f0f0f0")).toBe("#111827");
    expect(readableTextOn("#000000")).toBe("#ffffff");
    expect(readableTextOn("#111827")).toBe("#ffffff");
  });

  it("accepts an upper-case hex and one without the leading #", () => {
    expect(readableTextOn("#FFFFFF")).toBe("#111827");
    expect(readableTextOn("ffffff")).toBe("#111827");
  });

  it("reads an unparsable colour as white text", () => {
    expect(readableTextOn("#fff")).toBe("#ffffff");
    expect(readableTextOn("not a colour")).toBe("#ffffff");
    expect(readableTextOn("")).toBe("#ffffff");
  });

  it("answers one of the two text colours for every palette colour", () => {
    for (const c of MANAGER_PALETTE) expect(["#111827", "#ffffff"]).toContain(readableTextOn(c));
  });
});

describe("avatarTooltipLines (267)", () => {
  it("names the epic, the project and the state", () => {
    expect(avatarTooltipLines(avatar({ state: "waiting" }))).toEqual([
      "Epic: billing",
      "Project: alpha",
      "State: Waiting",
    ]);
  });

  it("says what needs the user when blocked, and what a question needs otherwise", () => {
    expect(avatarTooltipLines(avatar({ state: "blocked", needsYou: true }))).toContain("Needs you: blocked");
    expect(avatarTooltipLines(avatar({ state: "waiting", needsYou: true }))).toContain(
      "Needs you: a question is waiting for your answer"
    );
  });

  it("states the unread line only when nothing needs the user", () => {
    expect(avatarTooltipLines(avatar({ unread: true }))).toContain("New messages since you last opened it");
    const both = avatarTooltipLines(avatar({ needsYou: true, unread: true, state: "blocked" }));
    expect(both.some((l) => l.startsWith("New messages"))).toBe(false);
    expect(both).toContain("Needs you: blocked");
  });

  it("adds the set-manager hint when the manager was found by its title", () => {
    expect(avatarTooltipLines(avatar({ rerunSetManager: true }))).toContain(
      "Found by its pane title: re-run set-manager in this session"
    );
    expect(avatarTooltipLines(avatar({ rerunSetManager: false }))).not.toContain(
      "Found by its pane title: re-run set-manager in this session"
    );
  });

  it("keeps the set-manager hint next to a needs-you line", () => {
    const lines = avatarTooltipLines(avatar({ needsYou: true, state: "blocked", rerunSetManager: true }));
    expect(lines).toContain("Needs you: blocked");
    expect(lines.some((l) => l.startsWith("Found by its pane title"))).toBe(true);
  });
});

describe("startLineToasts (267)", () => {
  it("ok: a success toast with the copied line, then one warning per notice", () => {
    const result: ManagerStartLine = {
      ok: true,
      line: "cd '/r' && claude --resume 'x'",
      notices: ["Copied without the channel flag. why", "Claude Code asks you to confirm"],
    };
    const toasts = startLineToasts("billing", result);
    expect(toasts[0]).toEqual({
      message: "Copied the start command for billing: cd '/r' && claude --resume 'x'",
      variant: "success",
    });
    expect(toasts.slice(1)).toEqual([
      { message: "Copied without the channel flag. why", variant: "warning" },
      { message: "Claude Code asks you to confirm", variant: "warning" },
    ]);
  });

  it("ok with no notices: only the success toast", () => {
    expect(startLineToasts("billing", { ok: true, line: "l", notices: [] })).toHaveLength(1);
  });

  it("live: one warning saying nothing was copied because the manager is running", () => {
    const toasts = startLineToasts("billing", {
      ok: false,
      reason: "live",
      message: 'The manager of "billing" is already running: nothing was copied.',
    });
    expect(toasts).toHaveLength(1);
    expect(toasts[0].variant).toBe("warning");
    expect(toasts[0].message).toContain("already running");
  });

  it("error: one error toast and nothing copied", () => {
    const toasts = startLineToasts("ghost", { ok: false, reason: "error", message: 'no epic "ghost"' });
    expect(toasts).toEqual([{ message: 'Nothing copied for ghost: no epic "ghost"', variant: "error" }]);
  });
});
