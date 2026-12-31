// `454`: the manager page's pick and menu answer (core manager-page.ts pickManagerOption, answerManagerMenu) take a
// manager key only. A worker's pane id and an other session's key must be refused, with nothing typed in any pane.
// Real epic state in a temp checkout; a fake herdr that records every prompt and key. Unit only.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { createEpic, setManager } from "../../src/core/epics.js";
import { MANAGER_QUESTION_MARKER } from "../../src/core/manager-question-gate.js";
import { answerManagerMenu, pickManagerOption, type ManagerPageOptions } from "../../src/core/manager-page.js";
import { managerKey, type ManagerMessage, type ReadMessages } from "../../src/core/managers.js";
import type { HerdrPane, HerdrPort } from "../../src/core/herdr-client.js";
import { IDLE_WITH_A_NUMBERED_QUESTION, QUESTION_ABOVE_PERMISSION_MENU } from "./manager-screens-436.js";

const SID = "5a1f0c2e-7b3d-4e8a-9c61-0d2e4f6a8b10"; // the epic's manager
const SID_OTHER = "8d4c3f5b-0e6a-4b1d-8f94-3a5b7c9d0e43"; // an other session, asking a question
const MANAGER_PANE = "w1:p1";
const OTHER_PANE = "w1:p4";
const WORKER_PANE = "w1:p2";

let tmp = "";
let root = "";

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-454-pick-"));
  root = path.join(tmp, "alpha");
  fs.mkdirSync(path.join(root, ".git"), { recursive: true });
  root = fs.realpathSync(root);
  createEpic(root, "billing", { goal: "g" });
  setManager(root, "billing", "bill-mgr", SID);
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

const pane = (over: Partial<HerdrPane>): HerdrPane => ({
  paneId: MANAGER_PANE,
  agentStatus: "idle",
  title: "",
  sessionId: SID,
  cwd: root,
  ...over,
});

const question = (uuid: string): ManagerMessage => ({
  type: "assistant",
  uuid,
  message: { content: [{ type: "text", text: `${MANAGER_QUESTION_MARKER}\nShip 12?\n1. Yes, merge it\n2. No, wait` }] },
});

/** A fake herdr: the pane list it answers, the screen, and what gets typed (prompts and keys). */
function fakeHerdr(panes: HerdrPane[], screen: string) {
  const typed: string[][] = [];
  const port: HerdrPort = {
    listPanes: async () => panes,
    readPane: async () => screen,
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

/** The transcripts by session: the other session's transcript holds a question, so only the key decides. */
const reads: ReadMessages = async (sid) => (sid === SID_OTHER ? [question("q1")] : sid === SID ? [question("q1")] : []);

const otherKey = managerKey(root, `session:${SID_OTHER}`);
const otherPanes = (status: string): HerdrPane[] => [
  pane({ paneId: MANAGER_PANE, agentStatus: "idle" }),
  pane({ paneId: OTHER_PANE, sessionId: SID_OTHER, agentStatus: status, cwd: root }),
];

describe("a pick is for a manager, never a worker or an other session (454)", () => {
  it("a worker's pane id used as the key is unknown: nothing typed", async () => {
    const h = fakeHerdr(
      [pane({ paneId: WORKER_PANE, sessionId: "6b2a1d3f-8c4e-4f9b-8d72-1e3f5a7b9c21" })],
      IDLE_WITH_A_NUMBERED_QUESTION
    );
    const r = await pickManagerOption(WORKER_PANE, "q1", 2, {
      herdr: h.port,
      readMessages: reads,
    } as ManagerPageOptions);
    expect(r).toMatchObject({ ok: false, reason: "unknown" });
    expect(h.typed).toEqual([]);
  });

  it("an other session's key, idle with a question it asked: refused, nothing typed", async () => {
    const h = fakeHerdr(otherPanes("idle"), IDLE_WITH_A_NUMBERED_QUESTION);
    const r = await pickManagerOption(otherKey, "q1", 2, { herdr: h.port, readMessages: reads } as ManagerPageOptions);
    expect(r).toMatchObject({ ok: false, reason: "unknown" });
    expect(h.typed).toEqual([]);
  });

  it("an other session's key with its pane working: refused, nothing typed", async () => {
    const h = fakeHerdr(otherPanes("working"), IDLE_WITH_A_NUMBERED_QUESTION);
    const r = await pickManagerOption(otherKey, "q1", 2, { herdr: h.port, readMessages: reads } as ManagerPageOptions);
    expect(r).toMatchObject({ ok: false, reason: "unknown" });
    expect(h.typed).toEqual([]);
  });
});

describe("a menu answer is for a manager, never a worker or an other session (454)", () => {
  it("a worker's pane id as the key is unknown: nothing pressed", async () => {
    const h = fakeHerdr(
      [pane({ paneId: WORKER_PANE, agentStatus: "blocked", sessionId: "6b2a1d3f-8c4e-4f9b-8d72-1e3f5a7b9c21" })],
      QUESTION_ABOVE_PERMISSION_MENU
    );
    const r = await answerManagerMenu(WORKER_PANE, "approve", QUESTION_ABOVE_PERMISSION_MENU, {
      herdr: h.port,
      readMessages: reads,
    } as ManagerPageOptions);
    expect(r).toMatchObject({ ok: false, reason: "unknown" });
    expect(h.typed).toEqual([]);
  });

  it("an other session's key with its pane blocked on a permission menu: refused, nothing pressed", async () => {
    const h = fakeHerdr(otherPanes("blocked"), QUESTION_ABOVE_PERMISSION_MENU);
    const r = await answerManagerMenu(otherKey, "approve", QUESTION_ABOVE_PERMISSION_MENU, {
      herdr: h.port,
      readMessages: reads,
    } as ManagerPageOptions);
    expect(r).toMatchObject({ ok: false, reason: "unknown" });
    expect(h.typed).toEqual([]);
  });
});
