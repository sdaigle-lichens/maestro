// `445`: approval menus on the recorded layout (Claude Code 2.1.358, herdr 0.9.5), through the core page
// (loadManagerPage, answerManagerMenu, replyToManager, pickManagerOption) with a fake herdr and a fake transcript
// reader, plus the pure recogniser. Screens and questions: manager-screens-445.ts. The reply and pick checks run on
// the same screens as extra cases. Unit only: no herdr, no Electron, no live session.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { createEpic, setManager } from "../../src/core/epics.js";
import {
  managerKey,
  snapshotManagers,
  transcriptFacts,
  type ManagerMessage,
  type ReadMessages,
} from "../../src/core/managers.js";
import type { HerdrPane, HerdrPort } from "../../src/core/herdr-client.js";
import {
  answerManagerMenu,
  loadManagerPage,
  pickManagerOption,
  replyToManager,
  type ManagerPageOptions,
} from "../../src/core/manager-page.js";
import {
  approvalMenuBlock,
  menuForStatus,
  pendingApproval,
  recogniseMenu,
  screenMenuCheck,
} from "../../src/core/manager-menu.js";
import {
  REC_COMMIT_QUESTION,
  REC_COMMIT_SCREEN,
  REC_MERGE_QUESTION,
  REC_MERGE_SCREEN,
  REC_MERGE_WITH_QUESTION_ABOVE,
} from "./manager-screens-445.js";

const SID_A = "0b5e1d3a-9c2f-4a77-8d10-0123456789ab";
const RULE = "─".repeat(60);
const CLOSE = "─".repeat(44) + " maestro-mgr-00000000 ─";
const FOOTER = "  ↑/↓ to navigate · enter to select · esc to cancel";

// ── messages ────────────────────────────────────────────────────────────────────────────────────

/** The manager's AskUserQuestion, as a transcript entry. */
const ask = (id: string, input: unknown, parent?: string): ManagerMessage => ({
  type: "assistant",
  uuid: "a-" + id,
  parent_tool_use_id: parent,
  message: { content: [{ type: "tool_use", id, name: "AskUserQuestion", input }] },
});
const questionInput = (q: { question: string; header: string; options: unknown }) => ({
  questions: [{ question: q.question, header: q.header, multiSelect: false, options: q.options }],
});
const bash = (id: string): ManagerMessage => ({
  type: "assistant",
  uuid: "a-" + id,
  message: { content: [{ type: "tool_use", id, name: "Bash", input: { command: "rm -rf build" } }] },
});
const COMMIT_ASK = (id = "q1") => ask(id, questionInput(REC_COMMIT_QUESTION));
const MERGE_ASK = (id = "q2") => ask(id, questionInput(REC_MERGE_QUESTION));
const PERMISSION_SCREEN = ["Bash command", "  rm -rf build", "Do you want to proceed?", "❯ 1. Yes", "  2. No"].join(
  "\n"
);

// ── fakes ───────────────────────────────────────────────────────────────────────────────────────

let tmp: string;
let paneSeq = 0;
beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-445-"));
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

function project(): { root: string; key: string } {
  const root = path.join(tmp, "proj");
  fs.mkdirSync(path.join(root, ".git"), { recursive: true });
  createEpic(root, "billing", { goal: "billing goal" });
  setManager(root, "billing", "bill-mgr", SID_A);
  return { root, key: managerKey(root, "billing") };
}

function pane(root: string, over: Partial<HerdrPane> = {}): HerdrPane {
  paneSeq += 1;
  return {
    paneId: `w1:p${paneSeq}`,
    cwd: root,
    agentStatus: "blocked",
    title: "",
    sessionId: SID_A,
    ...over,
  } as HerdrPane;
}

/** A fake herdr: `screens` answer successive readPane calls (the last repeats); every key press and prompt is recorded. */
function fakeHerdr(panes: HerdrPane[] | null, screens: (string | null)[] = []) {
  const keys: { paneId: string; keys: string[] }[] = [];
  const prompts: string[] = [];
  const reads: string[] = [];
  let i = 0;
  const port: HerdrPort = {
    listPanes: async () => panes,
    readPane: async (paneId) => {
      reads.push(paneId);
      const s = screens[Math.min(i, screens.length - 1)];
      i += 1;
      return s ?? null;
    },
    promptAgent: async (paneId, text) => {
      prompts.push(`${paneId}:${text}`);
      return { ok: true };
    },
    sendKeys: async (paneId, k) => {
      keys.push({ paneId, keys: k });
      return { ok: true };
    },
    focusPane: async () => ({ ok: false as const, error: "not used here" }),
  } as HerdrPort;
  return { port, keys, prompts, reads };
}

const transcript =
  (messages: ManagerMessage[]): ReadMessages =>
  async (sid) =>
    sid === SID_A ? messages : [];
const opts = (herdr: HerdrPort, messages: ManagerMessage[]): ManagerPageOptions => ({
  herdr,
  readMessages: transcript(messages),
});

/** Claude Code's input box as the last thing on the screen (no menu open). */
const INPUT_BOX = [RULE, "❯ ", RULE].join("\n");

/** A menu block for `question` in the recorded layout, with its own wrapping and cursor (for the cases built here). */
function wrap(text: string, width: number): string[] {
  const out: string[] = [];
  let cur = "";
  for (const w of text.split(" ")) {
    if (cur !== "" && (cur + " " + w).length > width) {
      out.push(cur);
      cur = w;
    } else cur = cur === "" ? w : cur + " " + w;
  }
  if (cur !== "") out.push(cur);
  return out;
}
function block(header: string, question: string, cursor: "1" | "2" = "1", width = 70): string[] {
  return [
    RULE,
    `  Ask · ${header}`,
    "",
    ...wrap(question, width).map((l) => "  │ " + l),
    (cursor === "1" ? "  ❯ " : "    ") + "1. Approve",
    "       Picks at once.",
    (cursor === "2" ? "  ❯ " : "    ") + "2. Reject",
    "       Gives a reason.",
    "    3. Type something else",
    "",
    FOOTER,
    CLOSE,
  ];
}

// ── the recorded menus, by herdr's status ───────────────────────────────────────────────────────

const RECORDINGS = [
  { name: "recording 1 (commit stop)", screen: REC_COMMIT_SCREEN, ask: COMMIT_ASK, stop: "commit" },
  { name: "recording 2 (merge stop)", screen: REC_MERGE_SCREEN, ask: MERGE_ASK, stop: "merge" },
  {
    name: "recording 2 with the manager's numbered question above the menu",
    screen: REC_MERGE_WITH_QUESTION_ABOVE,
    ask: MERGE_ASK,
    stop: "merge",
  },
];

describe("445: approval buttons on the recorded menus, by status", () => {
  for (const rec of RECORDINGS) {
    for (const status of ["blocked", "idle", "done"]) {
      it(`${rec.name} under ${status}: Approve and Reject, the page needs the person, Approve sends 1, Reject sends 2`, async () => {
        const { key, root } = project();
        const h = fakeHerdr([pane(root, { agentStatus: status })], [rec.screen]);
        const res = await loadManagerPage(key, opts(h.port, [rec.ask()]));
        expect(res.ok).toBe(true);
        if (!res.ok) return;
        expect(res.page.menu).toMatchObject({ kind: "approval", stop: rec.stop, buttons: ["approve", "reject"] });
        expect(res.page.screen).toBe(rec.screen);
        expect(res.page.needsPerson).toBe(true);
        expect(res.page.canReply).toBe(false);
        expect(res.page.canPickOption).toBe(false);

        const a = fakeHerdr([pane(root, { agentStatus: status })], [rec.screen]);
        expect(await answerManagerMenu(key, "approve", rec.screen, opts(a.port, [rec.ask()]))).toEqual({
          ok: true,
          kind: "approval",
          button: "approve",
        });
        expect(a.keys.map((k) => k.keys)).toEqual([["1"]]);

        const r = fakeHerdr([pane(root, { agentStatus: status })], [rec.screen]);
        expect(await answerManagerMenu(key, "reject", rec.screen, opts(r.port, [rec.ask()]))).toEqual({
          ok: true,
          kind: "approval",
          button: "reject",
        });
        expect(r.keys.map((k) => k.keys)).toEqual([["2"]]);
      });
    }
  }

  it("the pending approval of each recording is read from the transcript alone (the badge's source)", () => {
    for (const rec of RECORDINGS) {
      expect(pendingApproval([rec.ask()])).toMatchObject({ stop: rec.stop });
      expect(transcriptFacts([rec.ask()]).approvalPending).toBe(true);
    }
  });

  it("menuForStatus gives the approval under idle and done, and a permission prompt under blocked only", () => {
    const bashMsgs = [bash("b1")];
    expect(menuForStatus("done", REC_COMMIT_SCREEN, [COMMIT_ASK()])).toMatchObject({ kind: "approval" });
    expect(menuForStatus("idle", REC_MERGE_SCREEN, [MERGE_ASK()])).toMatchObject({ kind: "approval" });
    expect(menuForStatus("idle", PERMISSION_SCREEN, bashMsgs)).toBeNull();
    expect(menuForStatus("done", PERMISSION_SCREEN, bashMsgs)).toBeNull();
    expect(menuForStatus("blocked", PERMISSION_SCREEN, bashMsgs)).toMatchObject({ kind: "permission" });
  });

  it.each([
    ["working", "working"],
    ["an unknown status", "unknown"],
    ["no status", null],
  ])("%s: no buttons, nothing pressed, no screen read", async (_name, status) => {
    const { key, root } = project();
    const h = fakeHerdr([pane(root, { agentStatus: status })], [REC_MERGE_SCREEN]);
    const res = await loadManagerPage(key, opts(h.port, [MERGE_ASK()]));
    expect(res.ok && res.page.menu).toBeNull();
    expect(res.ok && res.page.screen).toBeNull();
    expect(h.reads).toEqual([]);
    const a = fakeHerdr([pane(root, { agentStatus: status })], [REC_MERGE_SCREEN]);
    expect(await answerManagerMenu(key, "approve", REC_MERGE_SCREEN, opts(a.port, [MERGE_ASK()]))).toMatchObject({
      ok: false,
      reason: "not-blocked",
    });
    expect(a.keys).toEqual([]);
  });

  it("a manager not live in herdr: no buttons, nothing pressed", async () => {
    const { key } = project();
    const h = fakeHerdr(null, [REC_MERGE_SCREEN]);
    const res = await loadManagerPage(key, opts(h.port, [MERGE_ASK()]));
    expect(res.ok && res.page.live).toBe(false);
    expect(res.ok && res.page.menu).toBeNull();
    expect(h.reads).toEqual([]);
    const a = fakeHerdr(null, [REC_MERGE_SCREEN]);
    expect(await answerManagerMenu(key, "approve", REC_MERGE_SCREEN, opts(a.port, [MERGE_ASK()]))).toMatchObject({
      ok: false,
      reason: "not-live",
    });
    expect(a.keys).toEqual([]);
  });
});

// ── idle and done: when no button is shown ──────────────────────────────────────────────────────

describe("445: idle or done shows no button when", () => {
  it("nothing is pending: no screen read, no menu", async () => {
    const { key, root } = project();
    const h = fakeHerdr([pane(root, { agentStatus: "idle" })], [REC_MERGE_SCREEN]);
    const res = await loadManagerPage(key, opts(h.port, []));
    expect(res.ok && res.page.menu).toBeNull();
    expect(h.reads).toEqual([]);
  });

  it("the pending question carries no approval marker", async () => {
    const { key, root } = project();
    const plain = ask("q9", questionInput({ ...REC_MERGE_QUESTION, question: "Ship the merge?" }));
    const h = fakeHerdr([pane(root, { agentStatus: "done" })], [REC_MERGE_SCREEN]);
    const res = await loadManagerPage(key, opts(h.port, [plain]));
    expect(res.ok && res.page.menu).toBeNull();
    expect(h.reads).toEqual([]);
  });

  it("two calls are pending", async () => {
    const { key, root } = project();
    const h = fakeHerdr([pane(root, { agentStatus: "idle" })], [REC_MERGE_SCREEN]);
    const res = await loadManagerPage(key, opts(h.port, [MERGE_ASK(), bash("b9")]));
    expect(res.ok && res.page.menu).toBeNull();
    expect(h.reads).toEqual([]);
  });

  it("the screen shows the input box (no menu is open)", async () => {
    const { key, root } = project();
    const h = fakeHerdr([pane(root, { agentStatus: "idle" })], [REC_MERGE_SCREEN + "\n" + INPUT_BOX]);
    const res = await loadManagerPage(key, opts(h.port, [MERGE_ASK()]));
    expect(res.ok && res.page.menu).toBeNull();
    expect(res.ok && res.page.needsPerson).toBe(false);
  });

  it("the status alone: the screen does not end with the menu block", async () => {
    const { key, root } = project();
    const h = fakeHerdr([pane(root, { agentStatus: "idle" })], ["Working on the merge.\n1. Read the diff"]);
    const res = await loadManagerPage(key, opts(h.port, [MERGE_ASK()]));
    expect(res.ok && res.page.menu).toBeNull();
    expect(res.ok && res.page.screen).toBeNull();
    expect(res.ok && res.page.needsPerson).toBe(false);
  });

  it("a permission prompt under idle: no buttons, and Allow is refused with no keys", async () => {
    const { key, root } = project();
    const h = fakeHerdr([pane(root, { agentStatus: "idle" })], [PERMISSION_SCREEN]);
    const res = await loadManagerPage(key, opts(h.port, [bash("b1")]));
    expect(res.ok && res.page.menu).toBeNull();
    const a = fakeHerdr([pane(root, { agentStatus: "idle" })], [PERMISSION_SCREEN]);
    expect(await answerManagerMenu(key, "allow", PERMISSION_SCREEN, opts(a.port, [bash("b1")]))).toMatchObject({
      ok: false,
      reason: "unrecognised",
    });
    expect(a.keys).toEqual([]);
  });

  it("the screen changed since the page was read: refused, nothing pressed", async () => {
    const { key, root } = project();
    const seen = REC_MERGE_SCREEN.replace("I merge task-441 into local main.", "I merge task-441 into main.");
    const a = fakeHerdr([pane(root, { agentStatus: "idle" })], [REC_MERGE_SCREEN]);
    expect(await answerManagerMenu(key, "approve", seen, opts(a.port, [MERGE_ASK()]))).toMatchObject({
      ok: false,
      reason: "changed",
    });
    expect(a.keys).toEqual([]);
  });

  it("the pending question changed while the screen did not: refused, nothing pressed", async () => {
    const { key, root } = project();
    const changed = { ...REC_MERGE_QUESTION, question: REC_MERGE_QUESTION.question.replace("c346b18", "d000000") };
    const a = fakeHerdr([pane(root, { agentStatus: "idle" })], [REC_MERGE_SCREEN]);
    expect(
      await answerManagerMenu(key, "approve", REC_MERGE_SCREEN, opts(a.port, [ask("q7", questionInput(changed))]))
    ).toMatchObject({
      ok: false,
      reason: "unrecognised",
    });
    expect(a.keys).toEqual([]);
  });

  it("the fresh status is no longer idle when the button is pressed: refused, nothing pressed", async () => {
    const { key, root } = project();
    const p = pane(root, { agentStatus: "idle" });
    const h = fakeHerdr([p], [REC_MERGE_SCREEN]);
    expect((await loadManagerPage(key, opts(h.port, [MERGE_ASK()]))).ok).toBe(true);
    p.agentStatus = "working";
    const a = fakeHerdr([p], [REC_MERGE_SCREEN]);
    expect(await answerManagerMenu(key, "approve", REC_MERGE_SCREEN, opts(a.port, [MERGE_ASK()]))).toMatchObject({
      ok: false,
      reason: "not-blocked",
    });
    expect(a.keys).toEqual([]);
  });

  it("a reply or a numbered pick is refused while the menu is open, sent to nothing", async () => {
    const { key, root } = project();
    for (const status of ["idle", "done"]) {
      const h = fakeHerdr([pane(root, { agentStatus: status })], [REC_MERGE_SCREEN]);
      const reply = await replyToManager(key, "hello", h.port);
      expect(reply.ok).toBe(false);
      const pick = await pickManagerOption(key, "q2", 1, opts(h.port, [MERGE_ASK()]));
      expect(pick.ok).toBe(false);
      expect(h.keys).toEqual([]);
      expect(h.prompts).toEqual([]);
    }
  });
});

// ── the real layout: what sits above the block does not matter ──────────────────────────────────

describe("445: the closing block decides, whatever is above it", () => {
  const ABOVE_CASES: [string, string][] = [
    [
      "a full-length question that wraps over several lines",
      block("441 merge", REC_MERGE_QUESTION.question).join("\n"),
    ],
    ["the manager's numbered question above the menu", REC_MERGE_WITH_QUESTION_ABOVE],
    [
      "an echoed pick with a cursor above the menu",
      ["  ⏺ Picked", "❯ 2. Yes, they were there", "", REC_MERGE_SCREEN].join("\n"),
    ],
    [
      "several numbered lists above the menu",
      [
        "  1. Read the diff",
        "  2. Run the tests",
        "",
        "  1. first",
        "  2. second",
        "❯ 3. third",
        "",
        REC_MERGE_SCREEN,
      ].join("\n"),
    ],
  ];
  for (const [name, screen] of ABOVE_CASES) {
    it(`${name}: Approve and Reject are shown and Approve sends 1`, async () => {
      const { key, root } = project();
      const h = fakeHerdr([pane(root, { agentStatus: "idle" })], [screen]);
      const res = await loadManagerPage(key, opts(h.port, [MERGE_ASK()]));
      expect(res.ok && res.page.menu).toMatchObject({ kind: "approval", buttons: ["approve", "reject"] });
      const a = fakeHerdr([pane(root, { agentStatus: "idle" })], [screen]);
      expect(await answerManagerMenu(key, "approve", screen, opts(a.port, [MERGE_ASK()]))).toMatchObject({ ok: true });
      expect(a.keys.map((k) => k.keys)).toEqual([["1"]]);
    });
  }

  it("the cursor on Reject does not change the keys: they follow the asked order", () => {
    const screen = block("441 merge", REC_MERGE_QUESTION.question, "2").join("\n");
    expect(recogniseMenu(screen, [MERGE_ASK()])).toMatchObject({
      kind: "approval",
      keys: { approve: ["1"], reject: ["2"] },
    });
  });

  it("the screen checks read the recordings as a menu, not as an input box", () => {
    expect(screenMenuCheck(REC_COMMIT_SCREEN)).toBe("menu");
    expect(screenMenuCheck(REC_MERGE_SCREEN)).toBe("menu");
    expect(screenMenuCheck(REC_MERGE_WITH_QUESTION_ABOVE)).toBe("menu");
    expect(screenMenuCheck(REC_MERGE_SCREEN + "\n" + INPUT_BOX)).toBe("no-menu");
  });
});

// ── the block is refused when anything inside or around it is off ───────────────────────────────

function mutate(screen: string, from: string, to: string): string {
  const n = screen.split(from).length - 1;
  if (n !== 1) throw new Error(`${n} matches of ${JSON.stringify(from)}`);
  return screen.replace(from, () => to);
}
const dropLines = (screen: string, from: string, count: number): string => {
  const lines = screen.split("\n");
  const at = lines.findIndex((l) => l === from);
  if (at < 0) throw new Error("no line " + from);
  return lines.filter((_, i) => i < at || i >= at + count).join("\n");
};

describe("445: the block refuses an extra, missing, repeated or reordered option, a second cursor, and more", () => {
  const BLOCK_REFUSALS: [string, string][] = [
    [
      "a numbered line inside a description",
      mutate(REC_MERGE_SCREEN, "       I merge task-441", "       1. I merge task-441"),
    ],
    [
      "a numbered line in the question text",
      mutate(REC_MERGE_SCREEN, "│ [approval-escalation", "│ 1. [approval-escalation"),
    ],
    ["a second cursor line", mutate(REC_MERGE_SCREEN, "    2. Reject", "  ❯ 2. Reject")],
    ["no cursor line", mutate(REC_MERGE_SCREEN, "  ❯ 1. Approve", "    1. Approve")],
    [
      "an extra option",
      mutate(REC_MERGE_SCREEN, "    3. Type something else", "    3. Approve again\n    4. Type something else"),
    ],
    ["a missing option", dropLines(REC_MERGE_SCREEN, "    2. Reject", 2)],
    [
      "a changed order",
      mutate(mutate(REC_MERGE_SCREEN, "  ❯ 1. Approve", "  ❯ 1. Reject"), "    2. Reject", "    2. Approve"),
    ],
    ["text after the footer other than the closing rule", mutate(REC_MERGE_SCREEN, CLOSE, "  stray text\n" + CLOSE)],
    ["a second closing rule after the footer", REC_MERGE_SCREEN + "\n" + CLOSE],
    ["the block cut off at the top (no Ask line)", dropLines(REC_MERGE_SCREEN, "  Ask · 441 merge", 1)],
  ];
  for (const [name, screen] of BLOCK_REFUSALS) {
    it(`refuses ${name}: no buttons, no keys`, async () => {
      expect(recogniseMenu(screen, [MERGE_ASK()])).toBeNull();
      const { key, root } = project();
      const h = fakeHerdr([pane(root, { agentStatus: "idle" })], [screen]);
      const res = await loadManagerPage(key, opts(h.port, [MERGE_ASK()]));
      expect(res.ok && res.page.menu).toBeNull();
      const a = fakeHerdr([pane(root, { agentStatus: "idle" })], [screen]);
      expect(await answerManagerMenu(key, "approve", screen, opts(a.port, [MERGE_ASK()]))).toMatchObject({ ok: false });
      expect(a.keys).toEqual([]);
    });
  }

  it("refuses a menu whose question is not the pending one", () => {
    const other = { ...REC_MERGE_QUESTION, question: REC_MERGE_QUESTION.question.replace("merge", "merges") };
    expect(recogniseMenu(REC_MERGE_SCREEN, [ask("q5", questionInput(other))])).toBeNull();
    expect(approvalMenuBlock(REC_MERGE_SCREEN, { ...REC_MERGE_QUESTION, header: "441 commit" })).toBeNull();
  });
});

// ── the rail's badge: from the pending approval in the transcript, no screen read ──────────────

describe("445: the rail badge needs the person for an approval under idle or done", () => {
  const badge = async (status: string, messages: ManagerMessage[]) => {
    const { root } = project();
    const h = fakeHerdr([pane(root, { agentStatus: status })], [REC_MERGE_SCREEN]);
    const snap = await snapshotManagers({
      herdr: h.port,
      openProjectRoot: root,
      readMessages: transcript(messages),
      seen: {},
      now: Date.now(),
    });
    expect(h.reads).toEqual([]);
    return snap.avatars.find((a) => a.slug === "billing");
  };

  for (const status of ["idle", "done"]) {
    it(`${status} with the pending marked approval: needs you, the approval came from the transcript`, async () => {
      const a = await badge(status, [MERGE_ASK()]);
      expect(a).toMatchObject({ approvalPending: true, needsYou: true });
    });
  }

  it("working with the pending marked approval: no needs-you (the menu is not open)", async () => {
    const a = await badge("working", [MERGE_ASK()]);
    expect(a).toMatchObject({ approvalPending: true, needsYou: false });
  });

  it("idle with nothing pending: no needs-you", async () => {
    const a = await badge("idle", []);
    expect(a).toMatchObject({ approvalPending: false, needsYou: false });
  });

  it("idle with two calls pending: not an approval, no needs-you", async () => {
    const a = await badge("idle", [MERGE_ASK(), bash("b3")]);
    expect(a).toMatchObject({ approvalPending: false, needsYou: false });
  });
});
