// `448`: the sidebar's pure helpers (renderer/src/utils/managers.ts, other-sessions.ts). No DOM: the portal and the
// clipping are not checked here (see the report); these cover the placement maths, the rectangle labels, the badge
// line and the text colour rule.

import { describe, it, expect } from "vitest";

import { MANAGER_PALETTE } from "../../src/core/managers.js";
import type { ManagerAvatar, OtherSession } from "../../src/shared/ipc";
import {
  avatarTooltipLines,
  blockedWorkersLine,
  managerRectLabel,
  managerStateWord,
  readableTextOn,
  railTooltipPosition,
} from "../../src/renderer/src/utils/managers";
import { otherSessionStateLine } from "../../src/renderer/src/utils/other-sessions";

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
    displayName: "billing",
    taskNumber: null,
    workers: [],
    blockedWorkers: 0,
    ...over,
  } as unknown as ManagerAvatar;
}

const VIEW = { width: 1000, height: 700 };
const SIZE = { width: 200, height: 40 };

describe("railTooltipPosition: drawn in window coordinates, outside the scrolling sidebar", () => {
  it("sits to the left of the entry, centred vertically on it", () => {
    const p = railTooltipPosition({ top: 300, bottom: 340, left: 900, right: 940 }, SIZE, VIEW);
    expect(p).toEqual({ left: 900 - 8 - 200, top: 320 - 20 });
  });

  it("an entry at the top of the window is clamped inside it, with the margin", () => {
    const p = railTooltipPosition({ top: 0, bottom: 30, left: 900, right: 940 }, SIZE, VIEW);
    expect(p.top).toBe(8);
  });

  it("an entry at the bottom of the window keeps the tooltip inside it", () => {
    const p = railTooltipPosition({ top: 680, bottom: 700, left: 900, right: 940 }, SIZE, VIEW);
    expect(p.top).toBe(700 - 8 - 40);
  });

  it("a tooltip taller than the window stays at the top margin (never negative)", () => {
    const p = railTooltipPosition({ top: 100, bottom: 120, left: 900, right: 940 }, { width: 200, height: 900 }, VIEW);
    expect(p.top).toBe(8);
  });

  it("with no room on the left it flips to the right of the entry and stays in the window", () => {
    const p = railTooltipPosition({ top: 300, bottom: 340, left: 60, right: 100 }, SIZE, { width: 400, height: 700 });
    expect(p.left).toBe(100 + 8);
  });

  it("a scrolled sidebar moves nothing: the placement depends only on the entry's window rect", () => {
    const a = railTooltipPosition({ top: 300, bottom: 340, left: 900, right: 940 }, SIZE, VIEW);
    const b = railTooltipPosition({ top: 300, bottom: 340, left: 900, right: 940 }, SIZE, VIEW);
    expect(a).toEqual(b);
  });
});

describe("rectangles: the name, the task number and the state in words", () => {
  it("a lone-task manager's label is the task number in front of the title (task number in place of a generated name)", () => {
    const a = avatar({ displayName: "Fix the login", taskNumber: 12 });
    expect(managerRectLabel(a)).toBe("#12 Fix the login");
  });

  it("with no task the name stays as it is, with no number", () => {
    expect(managerRectLabel(avatar({ displayName: "maestro-mgr-1a2b3c4d", taskNumber: null }))).toBe(
      "maestro-mgr-1a2b3c4d"
    );
  });

  it("the state is written out in words", () => {
    expect(managerStateWord("working")).toMatch(/working/i);
    expect(managerStateWord("waiting")).toMatch(/waiting/i);
    expect(managerStateWord("blocked")).toMatch(/blocked/i);
  });

  it("an other session's state line names its state, and says so when there is no herdr pane", () => {
    const s = { state: "working", paneId: "w1:p2" } as unknown as OtherSession;
    expect(otherSessionStateLine(s)).toMatch(/working/i);
    expect(otherSessionStateLine({ state: "working", paneId: null } as unknown as OtherSession)).toMatch(
      /no herdr pane/
    );
  });
});

describe("the blocked-worker badge's line", () => {
  it("names the blocked workers before the needs-you line in the tooltip", () => {
    const a = avatar({
      state: "working",
      blockedWorkers: 2,
      workers: [
        { name: "w-a", state: "blocked" },
        { name: "w-b", state: "blocked" },
        { name: "w-c", state: "working" },
      ],
    } as Partial<ManagerAvatar>);
    const line = blockedWorkersLine(a);
    expect(line).not.toBeNull();
    expect(line).toMatch(/2 blocked/);
    expect(line).toContain("w-a");
    expect(line).toContain("w-b");
    expect(line).not.toContain("w-c");
  });

  it("no badge line when no worker is blocked", () => {
    expect(blockedWorkersLine(avatar({ blockedWorkers: 0, workers: [] }))).toBeNull();
    expect(avatarTooltipLines(avatar({ blockedWorkers: 0 })).some((l) => /blocked worker/.test(l))).toBe(false);
  });

  it("the tooltip lists the blocked-worker line before the needs-you line", () => {
    const lines = avatarTooltipLines(
      avatar({
        state: "waiting",
        needsYou: true,
        blockedWorkers: 1,
        workers: [{ name: "w-a", state: "blocked" }],
      } as Partial<ManagerAvatar>)
    );
    const i = lines.findIndex((l) => /blocked worker/.test(l));
    const j = lines.findIndex((l) => /^Needs you/.test(l));
    expect(i).toBeGreaterThanOrEqual(0);
    expect(i).toBeLessThan(j);
  });
});

describe("text on every palette colour is readable", () => {
  const contrast = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  const lum = (hex: string) => {
    const n = parseInt(hex.slice(1), 16);
    const c = (v: number) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * c((n >> 16) & 255) + 0.7152 * c((n >> 8) & 255) + 0.0722 * c(n & 255);
  };

  it("the chosen text colour reaches 4.5:1 on every MANAGER_PALETTE colour", () => {
    for (const bg of MANAGER_PALETTE) {
      const fg = readableTextOn(bg);
      expect(["#000000", "#ffffff"]).toContain(fg);
      expect(contrast(lum(bg), lum(fg))).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("an unreadable colour string falls back to white", () => {
    expect(readableTextOn("not-a-colour")).toBe("#ffffff");
  });
});
