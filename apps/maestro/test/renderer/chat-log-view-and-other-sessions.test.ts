// chat-log-view.ts and other-sessions.ts (`443`): the Chat / Log switch per tab, and the "Other sessions" entry helpers.

import { describe, it, expect } from "vitest";

import { chatViewForKey, viewForTab, withTabView } from "../../src/renderer/src/utils/chat-log-view";
import {
  otherSessionInitials,
  otherSessionStatus,
  otherSessionTooltipLines,
} from "../../src/renderer/src/utils/other-sessions";

describe("chat-log-view (443)", () => {
  it("shows the chat for a tab never chosen, and each tab keeps its own choice", () => {
    expect(viewForTab({}, null)).toBe("chat");
    let v = withTabView({}, null, "log");
    v = withTabView(v, "worker-a", "chat");
    expect(viewForTab(v, null)).toBe("log");
    expect(viewForTab(v, "worker-a")).toBe("chat");
    expect(viewForTab(v, "worker-b")).toBe("chat");
  });

  it("returns the same object when the choice does not change", () => {
    const v = withTabView({}, "w", "log");
    expect(withTabView(v, "w", "log")).toBe(v);
  });

  it("maps Left/Right/Home/End to the two views and ignores other keys", () => {
    expect(chatViewForKey("ArrowLeft")).toBe("chat");
    expect(chatViewForKey("Home")).toBe("chat");
    expect(chatViewForKey("ArrowRight")).toBe("log");
    expect(chatViewForKey("End")).toBe("log");
    expect(chatViewForKey("Enter")).toBeUndefined();
  });
});

describe("other-sessions (443)", () => {
  const session = (over: Partial<Record<string, unknown>> = {}) =>
    ({
      id: "s1",
      sessionId: "s1",
      name: "Fix login bug",
      projectRoot: "/p/app",
      projectName: "app",
      worktree: null,
      paneId: null,
      state: "live",
      ...over,
    }) as never;

  it("builds two-letter initials from the first two words, else the first two characters", () => {
    expect(otherSessionInitials("Fix login bug")).toBe("FL");
    expect(otherSessionInitials("solo")).toBe("SO");
    expect(otherSessionInitials("")).toBe("?");
  });

  it("says a session without a herdr pane, and names its worktree", () => {
    expect(otherSessionTooltipLines(session())).toEqual(["Fix login bug", "Project: app", "Live (no herdr pane)"]);
    const withPane = otherSessionTooltipLines(
      session({ paneId: "p1", worktree: "/p/app/.worktrees/task-9", state: "working" })
    );
    expect(withPane).toEqual(["Fix login bug", "Project: app", "Worktree: task-9", "Working"]);
  });

  it("is loading before the first list, live while listed, and gone once the list drops it", () => {
    expect(otherSessionStatus(null, "s1")).toEqual({ status: "loading" });
    const snap = { sessions: [session()] } as never;
    expect(otherSessionStatus(snap, "s1")).toMatchObject({ status: "live" });
    expect(otherSessionStatus({ sessions: [] } as never, "s1")).toEqual({ status: "gone" });
  });
});
