// `436` Part B: never type into an open menu. The screen check over herdr screens (one real, the rest ASSUMED in
// the real screen's layout or reused from the recorded `269` menus: manager-screens-436.ts), and the reply and
// pick refusals through the page's interface with real epic state in a tmp project and a fake herdr. Unit only.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { createEpic, setManager } from "../../src/core/epics.js";
import { MANAGER_QUESTION_MARKER } from "../../src/core/manager-question-gate.js";
import { hasPendingQuestionMenu, pendingToolUse, screenMenuCheck } from "../../src/core/manager-menu.js";
import { createQuestionMemory } from "../../src/core/manager-question-memory.js";
import { loadManagerPage, pickManagerOption, pickRefusal, replyToManager } from "../../src/core/manager-page.js";
import { managerKey, type ManagerMessage, type ReadMessages } from "../../src/core/managers.js";
import type { HerdrPane, HerdrPort } from "../../src/core/herdr-client.js";
import {
  CANNOT_TELL,
  IDLE_AFTER_A_NUMBERED_PICK,
  IDLE_WITH_A_NUMBERED_QUESTION,
  QUESTION_ABOVE_APPROVAL_MENU,
  QUESTION_ABOVE_PERMISSION_MENU,
  WORKING_ON_AN_ORDINARY_TOOL,
} from "./manager-screens-436.js";

const SID_A = "0b5e1d3a-9c2f-4a77-8d10-0123456789ab";
const SID_B = "1c6f2e4b-0d3a-4b88-9e21-123456789abc";
const Q = MANAGER_QUESTION_MARKER;

const NORMAL = { WORKING_ON_AN_ORDINARY_TOOL, IDLE_WITH_A_NUMBERED_QUESTION, IDLE_AFTER_A_NUMBERED_PICK };
const MENUS = { QUESTION_ABOVE_APPROVAL_MENU, QUESTION_ABOVE_PERMISSION_MENU };

describe("is a menu open on the screen (436)", () => {
  it.each(Object.entries(NORMAL))("%s: no menu (the input box is the last thing drawn)", (_n, screen) => {
    expect(screenMenuCheck(screen)).toBe("no-menu");
  });

  it.each(Object.entries(MENUS))("%s: a menu, though a numbered question is above it", (_n, screen) => {
    expect(screenMenuCheck(screen)).toBe("menu");
  });

  it("an input box holding a draft is still no menu; a screen with neither box nor cursor cannot tell", () => {
    expect(screenMenuCheck(IDLE_WITH_A_NUMBERED_QUESTION.replace(/^❯$/m, "❯ 2. No, wait"))).toBe("no-menu");
    expect(screenMenuCheck(CANNOT_TELL)).toBe("cannot-tell");
    expect(screenMenuCheck("")).toBe("cannot-tell");
  });

  it("a menu drawn below an old input box is a menu (the box is not the last thing drawn)", () => {
    expect(screenMenuCheck(`${IDLE_WITH_A_NUMBERED_QUESTION}\n${QUESTION_ABOVE_PERMISSION_MENU}`)).toBe("menu");
  });
});

// ── fixtures ────────────────────────────────────────────────────────────────────────────────────

let tmp: string;
let root: string;
let key: string;
beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-436b-"));
  root = path.join(tmp, "alpha");
  fs.mkdirSync(path.join(root, ".git"), { recursive: true });
  createEpic(root, "billing", { goal: "g" });
  setManager(root, "billing", "bill-mgr", SID_A);
  key = managerKey(root, "billing");
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

const pane = (over: Partial<HerdrPane> = {}): HerdrPane => ({
  paneId: "w1:p1",
  agentStatus: "idle",
  title: "",
  sessionId: SID_A,
  cwd: root,
  ...over,
});

/**
 * A fake herdr: `lists` are the pane lists answered in turn (the last one repeats), `screen` what
 * `agent read` answers (an Error: it throws). Records what is typed.
 */
function fakeHerdr(lists: HerdrPane[][], screen: string | null | Error = IDLE_WITH_A_NUMBERED_QUESTION) {
  const typed: string[][] = [];
  let n = 0;
  const port: HerdrPort = {
    listPanes: async () => lists[Math.min(n++, lists.length - 1)] ?? [],
    readPane: async () => {
      if (screen instanceof Error) throw screen;
      return screen;
    },
    promptAgent: async (id, text) => {
      typed.push([id, text]);
      return { ok: true };
    },
    sendKeys: async (id, keys) => {
      typed.push([id, keys]);
      return { ok: true };
    },
    focusPane: async () => ({ ok: true }),
  };
  return { port, typed };
}

const question = (uuid: string): ManagerMessage => ({
  type: "assistant",
  uuid,
  message: { content: [{ type: "text", text: `${Q}\nShip 12?\n1. Yes, merge it\n2. No, wait` }] },
});
/** An unanswered AskUserQuestion of the manager (assumed shape, as the samples' asks). */
const pendingAsk: ManagerMessage = {
  type: "assistant",
  uuid: "ask1",
  message: {
    content: [
      {
        type: "tool_use",
        id: "toolu_ask1",
        name: "AskUserQuestion",
        input: {
          questions: [{ question: "Go?", multiSelect: false, options: [{ label: "Approve" }, { label: "Reject" }] }],
        },
      },
    ],
  },
};
const reads =
  (messages: ManagerMessage[]): ReadMessages =>
  async (sid) =>
    sid === SID_A ? messages : [];

// ── replies ─────────────────────────────────────────────────────────────────────────────────────

describe("a typed reply is never typed into an open menu (436)", () => {
  it.each(Object.entries(NORMAL))("%s: the reply is sent", async (_n, screen) => {
    const h = fakeHerdr([[pane()]], screen);
    expect(await replyToManager(key, "go on", h.port)).toMatchObject({ ok: true, state: "waiting" });
    expect(h.typed).toEqual([["w1:p1", "go on"]]);
  });

  it.each([
    ["an approval menu", QUESTION_ABOVE_APPROVAL_MENU, "A menu is open"],
    ["a permission menu", QUESTION_ABOVE_PERMISSION_MENU, "A menu is open"],
    ["a screen it cannot judge", CANNOT_TELL, "cannot tell"],
    ["a failed read", null, "could not be read"],
    ["a throwing read", new Error("herdr went away"), "could not be read"],
  ] as const)("%s: refused, nothing typed", async (_n, screen, words) => {
    const h = fakeHerdr([[pane()]], screen);
    const r = await replyToManager(key, "2", h.port);
    expect(r).toMatchObject({ ok: false, reason: "menu", message: expect.stringContaining(words) });
    expect(r.ok === false && r.message).toContain("Nothing was sent");
    expect(h.typed).toEqual([]);
  });

  it("a working manager whose screen shows a menu (assumed: herdr says working) is refused too", async () => {
    const h = fakeHerdr([[pane({ agentStatus: "working" })]], QUESTION_ABOVE_PERMISSION_MENU);
    expect(await replyToManager(key, "2", h.port)).toMatchObject({ ok: false, reason: "menu" });
    expect(h.typed).toEqual([]);
  });

  it("a move from waiting to working before the last lookup still sends, with the fresh state", async () => {
    const h = fakeHerdr([[pane()], [pane({ agentStatus: "working" })]]);
    expect(await replyToManager(key, "go", h.port)).toMatchObject({ ok: true, state: "working" });
    expect(h.typed).toEqual([["w1:p1", "go"]]);
  });

  it("another pane, another session in the same pane, a blocked or a gone pane at the last lookup: nothing typed", async () => {
    for (const [next, reason] of [
      [[pane({ paneId: "w1:p9" })], "changed"],
      [[pane({ sessionId: SID_B })], "not-live"],
      [[pane({ agentStatus: "blocked" })], "blocked"],
      [[], "not-live"],
    ] as const) {
      const h = fakeHerdr([[pane()], [...next]]);
      expect(await replyToManager(key, "go", h.port)).toMatchObject({ ok: false, reason });
      expect(h.typed).toEqual([]);
    }
  });

  it("a pending AskUserQuestion with clearly no menu on screen: the reply is sent (the transcript is not needed)", async () => {
    const h = fakeHerdr([[pane()]], IDLE_WITH_A_NUMBERED_QUESTION);
    expect(await replyToManager(key, "go", h.port)).toMatchObject({ ok: true });
    const page = await loadManagerPage(key, { herdr: h.port, readMessages: reads([question("q1"), pendingAsk]) });
    expect(page.ok && page.page).toMatchObject({ canReply: true, canPickOption: false });
  });
});

// ── picks ───────────────────────────────────────────────────────────────────────────────────────

describe("a pick is never typed into an open menu, nor from a question the fresh read lacks (436)", () => {
  it("a waiting manager with no menu takes the pick", async () => {
    const h = fakeHerdr([[pane()]]);
    expect(
      await pickManagerOption(key, "q1", 2, { herdr: h.port, readMessages: reads([question("q1")]) })
    ).toMatchObject({
      ok: true,
      reply: "2. No, wait",
    });
    expect(h.typed).toEqual([["w1:p1", "2. No, wait"]]);
  });

  it("a pending AskUserQuestion refuses the pick and disables the options, even with no menu on screen", async () => {
    const h = fakeHerdr([[pane()]], IDLE_WITH_A_NUMBERED_QUESTION);
    const readMessages = reads([question("q1"), pendingAsk]);
    expect(hasPendingQuestionMenu([question("q1"), pendingAsk])).toBe(true);
    const r = await pickManagerOption(key, "q1", 1, { herdr: h.port, readMessages });
    expect(r).toMatchObject({ ok: false, reason: "menu", message: expect.stringContaining("asking through a menu") });
    expect(h.typed).toEqual([]);
    const page = await loadManagerPage(key, { herdr: h.port, readMessages });
    expect(page.ok && page.page).toMatchObject({
      canPickOption: false,
      pickBlockedReason: expect.stringContaining("menu"),
    });
  });

  it.each([
    ["an approval menu", QUESTION_ABOVE_APPROVAL_MENU],
    ["a permission menu", QUESTION_ABOVE_PERMISSION_MENU],
    ["a screen it cannot judge", CANNOT_TELL],
    ["a failed read", null],
  ] as const)("%s on screen: refused, nothing typed", async (_n, screen) => {
    const h = fakeHerdr([[pane()]], screen);
    expect(
      await pickManagerOption(key, "q1", 1, { herdr: h.port, readMessages: reads([question("q1")]) })
    ).toMatchObject({
      ok: false,
      reason: "menu",
    });
    expect(h.typed).toEqual([]);
  });

  it.each([null, "waiting", "unknown"])(
    "herdr status %s: the pick is refused and the options disabled",
    async (status) => {
      expect(pickRefusal("waiting", status)).toMatchObject({ reason: "status-unknown" });
      const h = fakeHerdr([[pane({ agentStatus: status })]]);
      const readMessages = reads([question("q1")]);
      expect(await pickManagerOption(key, "q1", 1, { herdr: h.port, readMessages })).toMatchObject({
        ok: false,
        reason: "status-unknown",
      });
      const page = await loadManagerPage(key, { herdr: h.port, readMessages });
      expect(page.ok && page.page).toMatchObject({ state: "waiting", canReply: true, canPickOption: false });
      expect(await replyToManager(key, "go", h.port)).toMatchObject({ ok: true });
      expect(h.typed).toEqual([["w1:p1", "go"]]);
    }
  );

  it("a fresh read that leaves the remembered question out types nothing", async () => {
    const h = fakeHerdr([[pane()]]);
    const questions = createQuestionMemory();
    const t0 = "2026-12-29T14:30:00.000Z";
    const t1 = "2026-12-29T14:30:10.000Z";
    const asked = { ...question("q1"), timestamp: t1 };
    const page = await loadManagerPage(key, { herdr: h.port, readMessages: reads([asked]), questions });
    expect(page.ok && page.page.pinnedQuestion?.id).toBe("q1");
    const older: ManagerMessage = { type: "assistant", uuid: "a0", message: { content: "x" }, timestamp: t0 };
    const r = await pickManagerOption(key, "q1", 1, { herdr: h.port, readMessages: reads([older]), questions });
    expect(r).toMatchObject({
      ok: false,
      reason: "changed",
      message: expect.stringContaining("did not show this question"),
    });
    expect(h.typed).toEqual([]);
  });

  it("a waiting-to-working move, another pane or another session at the last lookup refuses the pick", async () => {
    for (const [next, reason] of [
      [[pane({ agentStatus: "working" })], "working"],
      [[pane({ paneId: "w1:p9" })], "changed"],
      [[pane({ sessionId: SID_B })], "not-live"],
    ] as const) {
      const h = fakeHerdr([[pane()], [...next]]);
      expect(
        await pickManagerOption(key, "q1", 1, { herdr: h.port, readMessages: reads([question("q1")]) })
      ).toMatchObject({
        ok: false,
        reason,
      });
      expect(h.typed).toEqual([]);
    }
  });
});

describe("pending-menu recognition is unchanged by Part A (436)", () => {
  it("a compaction summary or interruption after an ask still answers it, as before", () => {
    const summary: ManagerMessage = {
      type: "user",
      uuid: "c1",
      message: { content: "This session is being continued from a previous conversation that ran out of context." },
    };
    expect(pendingToolUse([pendingAsk])?.name).toBe("AskUserQuestion");
    expect(pendingToolUse([pendingAsk, summary])).toBeNull();
  });
});
