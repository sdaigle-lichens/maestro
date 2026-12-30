// `435`: managers with no epic get an avatar and a manager page. Real epic and lone-task scope state files and
// task files in tmp projects, a fake herdr (HerdrPort) and a fake transcript reader. Unit only: no Electron, no
// live herdr, no real session.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { createEpic, setManager } from "../../src/core/epics.js";
import { sessionPathsFor } from "../../src/core/session-paths.js";
import {
  loneTaskTitle,
  managerKey,
  sessionManagerInitials,
  sessionManagerKey,
  snapshotManagers,
  type ManagerMessage,
  type ReadMessages,
} from "../../src/core/managers.js";
import { IDLE_WITH_A_NUMBERED_QUESTION } from "./manager-screens-436.js";
import type { HerdrPane, HerdrPort } from "../../src/core/herdr-client.js";
import {
  answerManagerMenu,
  focusManager,
  loadManagerPage,
  managerReviewFile,
  pickManagerOption,
  replyToManager,
} from "../../src/core/manager-page.js";
import { loadManagerCompletions } from "../../src/core/manager-completions.js";
import { MANAGER_QUESTION_MARKER } from "../../src/core/manager-question-gate.js";

const SID_A = "0b5e1d3a-9c2f-4a77-8d10-0123456789ab";
const SID_B = "1c6f2e4b-0d3a-4b88-9e21-123456789abc";
const SID_W = "2d7a3f5c-1e4b-4c99-8f32-23456789abcd";
const SID_OLD = "3e8b4a6d-2f5c-4daa-9043-3456789abcde";

let tmp: string;
beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-435-"));
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

function project(name = "alpha"): string {
  const root = path.join(tmp, name);
  fs.mkdirSync(path.join(root, ".git"), { recursive: true });
  return root;
}

/** A lone-task scope's state file, its manager recorded with a name, an optional id and a set time. */
function scope(root: string, num: string, manager: { name: string; sid?: string; at: string }, title?: string) {
  const task = `${num}-task-${num}.md`;
  const dir = path.join(root, ".claude", "managed-tasks", num);
  fs.mkdirSync(dir, { recursive: true });
  const m = { name: manager.name, set_at: manager.at, ...(manager.sid ? { session_id: manager.sid } : {}) };
  fs.writeFileSync(
    path.join(dir, "state.json"),
    JSON.stringify({ slug: `task:${num}`, created_at: manager.at, manager: m, workers: [], log: [], task })
  );
  if (title !== undefined) {
    const tasks = path.join(root, ".claude", "maestro-tasks");
    fs.mkdirSync(tasks, { recursive: true });
    fs.writeFileSync(path.join(tasks, task), `# ${title}\n\nbody\n`);
  }
}

/** The session's own stored name record. */
function stored(root: string, sid: string, name: string, role: "manager" | "worker") {
  const p = sessionPathsFor(path.join(root, ".claude"), sid)!;
  fs.mkdirSync(p.dir, { recursive: true });
  fs.writeFileSync(p.state, JSON.stringify({ session_name: name, session_name_role: role }));
}

let seq = 0;
function pane(over: Partial<HerdrPane> & { cwd: string }): HerdrPane {
  seq += 1;
  return { paneId: `w1:p${seq}`, agentStatus: "idle", title: "", sessionId: null, ...over };
}

function recordingHerdr(panes: HerdrPane[]) {
  const calls: unknown[][] = [];
  const port: HerdrPort = {
    listPanes: async () => panes,
    readPane: async () => IDLE_WITH_A_NUMBERED_QUESTION,
    promptAgent: async (id, text) => {
      calls.push(["prompt", id, text]);
      return { ok: true };
    },
    sendKeys: async (id, keys) => {
      calls.push(["keys", id, keys]);
      return { ok: true };
    },
    focusPane: async (id) => {
      calls.push(["focus", id]);
      return { ok: true };
    },
  };
  return { port, calls };
}

const none: ReadMessages = async () => [];
const snap = (herdr: HerdrPort, openProjectRoot: string | null = null) =>
  snapshotManagers({ herdr, openProjectRoot, readMessages: none, seen: {}, now: Date.now() });

describe("who is a non-epic manager (435)", () => {
  it("a session recorded on several lone tasks has one avatar showing the latest task's number", async () => {
    const root = project();
    scope(root, "101", { name: "mgr", sid: SID_A, at: "2026-12-01T10:00:00.000Z" }, "First task");
    scope(root, "205", { name: "mgr", sid: SID_A, at: "2026-12-03T10:00:00.000Z" }, "Second task");
    scope(root, "150", { name: "mgr", sid: SID_A, at: "2026-12-02T10:00:00.000Z" });
    const s = await snap(recordingHerdr([pane({ cwd: root, sessionId: SID_A, title: "mgr" })]).port);
    expect(s.avatars).toHaveLength(1);
    expect(s.avatars[0]).toMatchObject({
      key: sessionManagerKey(root, SID_A),
      kind: "session",
      initials: "205",
      sessionName: "mgr",
      rerunSetManager: false,
      tasks: [
        { number: "205", title: "Second task" },
        { number: "150", title: "150-task-150.md" },
        { number: "101", title: "First task" },
      ],
    });
  });

  it("a stored-role manager with no task gets initials from its generated name, distinct per id", async () => {
    const root = project();
    stored(root, SID_A, "maestro-mgr-d07df4be", "manager");
    stored(root, SID_B, "maestro-mgr-c82c53c2", "manager");
    const s = await snap(
      recordingHerdr([pane({ cwd: root, sessionId: SID_A }), pane({ cwd: root, sessionId: SID_B })]).port
    );
    expect(s.avatars.map((a) => [a.kind, a.initials, a.tasks.length])).toEqual([
      ["session", "C8", 0],
      ["session", "D0", 0],
    ]);
    expect(sessionManagerInitials("Release Captain", [])).toBe("RC");
  });

  it("a worker and an unrecorded pane have no avatar, and their session keys are refused everywhere", async () => {
    const root = project();
    stored(root, SID_W, "maestro-2d7a3f5c", "worker");
    const h = recordingHerdr([
      pane({ cwd: root, sessionId: SID_W, title: "maestro-2d7a3f5c" }),
      pane({ cwd: root, sessionId: SID_B, title: "stranger" }),
    ]);
    expect((await snap(h.port)).avatars).toEqual([]);
    const opts = { herdr: h.port, readMessages: none };
    for (const sid of [SID_W, SID_B]) {
      const key = sessionManagerKey(root, sid);
      expect(await loadManagerPage(key, opts)).toMatchObject({ ok: false, reason: "unknown" });
      expect(await replyToManager(key, "hi", h.port)).toMatchObject({ ok: false, reason: "unknown" });
      expect(await pickManagerOption(key, "q", 1, opts)).toMatchObject({ ok: false, reason: "unknown" });
      expect(await focusManager(key, h.port)).toMatchObject({ ok: false, reason: "unknown" });
      expect(await answerManagerMenu(key, "approve", "screen", opts)).toMatchObject({ ok: false, reason: "unknown" });
      expect(await managerReviewFile(key, opts)).toMatchObject({ ok: false, reason: "unknown" });
      expect(await loadManagerCompletions(key, { bundledAgentsDir: null, herdr: h.port })).toMatchObject({
        ok: false,
        reason: "unknown",
      });
    }
    expect(h.calls).toEqual([]);
  });

  it("a session managing an epic and a lone task appears once, under the epic", async () => {
    const root = project();
    createEpic(root, "billing", { goal: "g" });
    setManager(root, "billing", "bill-mgr", SID_A);
    scope(root, "101", { name: "bill-mgr", sid: SID_A, at: "2026-12-01T10:00:00.000Z" });
    const s = await snap(recordingHerdr([pane({ cwd: root, sessionId: SID_A, title: "bill-mgr" })]).port);
    expect(s.avatars.map((a) => [a.kind, a.key, a.initials])).toEqual([["epic", managerKey(root, "billing"), "BI"]]);
  });
});

describe("the session key (435)", () => {
  it("stays the same when the session takes another lone task, and the page still loads", async () => {
    const root = project();
    scope(root, "101", { name: "mgr", sid: SID_A, at: "2026-12-01T10:00:00.000Z" });
    const h = recordingHerdr([pane({ cwd: root, sessionId: SID_A, title: "mgr" })]);
    const before = (await snap(h.port)).avatars[0]!.key;
    scope(root, "102", { name: "mgr", sid: SID_A, at: "2026-12-02T10:00:00.000Z" });
    const after = (await snap(h.port)).avatars[0]!;
    expect(after.key).toBe(before);
    expect(after.initials).toBe("102");
    const page = await loadManagerPage(before, { herdr: h.port, readMessages: none });
    expect(page.ok && page.page).toMatchObject({
      key: before,
      kind: "session",
      live: true,
      plainQuestionsUngated: false,
    });
  });

  it("after /clear keeps one avatar with both tasks and the re-run hint until both match by id", async () => {
    const root = project();
    scope(root, "101", { name: "mgr", sid: SID_OLD, at: "2026-12-01T10:00:00.000Z" });
    scope(root, "102", { name: "mgr", sid: SID_OLD, at: "2026-12-02T10:00:00.000Z" });
    const h = recordingHerdr([pane({ cwd: root, sessionId: SID_B, title: "mgr" })]);
    const shape = async () =>
      (await snap(h.port)).avatars.map((a) => [a.key, a.initials, a.tasks.map((t) => t.number), a.rerunSetManager]);
    const key = sessionManagerKey(root, SID_B);
    expect(await shape()).toEqual([[key, "102", ["102", "101"], true]]);
    setManager(root, "task:101", "mgr", SID_B);
    expect(await shape()).toEqual([[key, "101", ["101", "102"], true]]);
    setManager(root, "task:102", "mgr", SID_B);
    expect(await shape()).toEqual([[key, "102", ["102", "101"], false]]);
  });

  it("opens the epic's page once the session manages an epic", async () => {
    const root = project();
    scope(root, "101", { name: "mgr", sid: SID_A, at: "2026-12-01T10:00:00.000Z" });
    const h = recordingHerdr([pane({ cwd: root, sessionId: SID_A, title: "mgr" })]);
    const key = sessionManagerKey(root, SID_A);
    createEpic(root, "billing", { goal: "g" });
    setManager(root, "billing", "mgr", SID_A);
    const page = await loadManagerPage(key, { herdr: h.port, readMessages: none });
    expect(page.ok && page.page).toMatchObject({ key: managerKey(root, "billing"), kind: "epic", slug: "billing" });
    expect(await replyToManager(key, "hi", h.port)).toMatchObject({ ok: true });
  });
});

describe("the session manager's page and actions (435)", () => {
  it("replies, focuses and reads the transcript by the session", async () => {
    const root = project();
    scope(root, "101", { name: "mgr", sid: SID_A, at: "2026-12-01T10:00:00.000Z" }, "Do it");
    const p = pane({ cwd: root, sessionId: SID_A, title: "mgr" });
    const h = recordingHerdr([p]);
    const msg: ManagerMessage = {
      type: "assistant",
      uuid: "u1",
      message: { content: [{ type: "text", text: "hello" }] },
    };
    const read: ReadMessages = async (sid) => (sid === SID_A ? [msg] : []);
    const key = sessionManagerKey(root, SID_A);
    const page = await loadManagerPage(key, { herdr: h.port, readMessages: read });
    expect(page.ok && page.page).toMatchObject({
      kind: "session",
      sessionName: "mgr",
      tasks: [{ number: "101", task: "101-task-101.md", title: "Do it" }],
      paneId: p.paneId,
      canReply: true,
      entries: [{ kind: "manager", text: "hello" }],
    });
    expect(await replyToManager(key, "go", h.port)).toMatchObject({ ok: true });
    expect(await focusManager(key, h.port)).toEqual({ ok: true });
    expect(h.calls).toEqual([
      ["prompt", p.paneId, "go"],
      ["focus", p.paneId],
    ]);
    expect(await loadManagerCompletions(key, { bundledAgentsDir: null, herdr: h.port })).toMatchObject({
      ok: true,
      projectRoot: root,
    });
  });

  it("a manager with no task gets the plain-questions hint", async () => {
    const root = project();
    stored(root, SID_A, "Release Captain", "manager");
    const h = recordingHerdr([pane({ cwd: root, sessionId: SID_A })]);
    const page = await loadManagerPage(sessionManagerKey(root, SID_A), { herdr: h.port, readMessages: none });
    expect(page.ok && page.page).toMatchObject({
      sessionName: "Release Captain",
      tasks: [],
      plainQuestionsUngated: true,
    });
  });

  it("an ended session a lone-task scope records loads as not running; one recorded nowhere is refused", async () => {
    const root = project();
    scope(root, "101", { name: "mgr", sid: SID_A, at: "2026-12-01T10:00:00.000Z" });
    stored(root, SID_B, "maestro-mgr-1c6f2e4b", "manager");
    const h = recordingHerdr([]);
    const opts = { herdr: h.port, readMessages: none };
    const ended = await loadManagerPage(sessionManagerKey(root, SID_A), opts);
    expect(ended.ok && ended.page).toMatchObject({ live: false, canReply: false, tasks: [{ number: "101" }] });
    expect(await replyToManager(sessionManagerKey(root, SID_A), "x", h.port)).toMatchObject({ reason: "not-live" });
    const gone = sessionManagerKey(root, SID_B);
    expect(await loadManagerPage(gone, opts)).toMatchObject({ ok: false, reason: "unknown" });
    expect(await replyToManager(gone, "x", h.port)).toMatchObject({ ok: false, reason: "unknown" });
    expect(h.calls).toEqual([]);
  });

  it("lists no closed non-epic manager under Not running", async () => {
    const root = project();
    scope(root, "101", { name: "mgr", sid: SID_A, at: "2026-12-01T10:00:00.000Z" });
    const s = await snap(recordingHerdr([]).port, root);
    expect(s.notRunning).toEqual([]);
  });
});

// ── 435: pick, menu answer and review file with a session key; herdr down; key refusals; titles ─────────────

const MARKED_101 = "[approval-escalation:101-task-101.md:human-review] Approve the review at commit abcdef1?";
/** `445`: the approval menu in Claude Code's layout, for question 101 (header `Approval`). */
const APPROVAL_SCREEN_435 = [
  "────────────────────────────────────────────────────────────",
  "  Ask · Approval",
  "",
  "  │ [approval-escalation:101-task-101.md:human-review] Approve the review",
  "  │ at commit abcdef1?",
  "  ❯ 1. Approve",
  "       Picks at once.",
  "    2. Reject",
  "       Gives a reason.",
  "    3. Type something else",
  "",
  "  ↑/↓ to navigate · enter to select · esc to cancel",
  "──────────────────────────────────────────── maestro-mgr-00000000 ─",
].join("\n");
const askApproval = (uuid: string, question: string): ManagerMessage => ({
  type: "assistant",
  uuid,
  message: {
    content: [
      {
        type: "tool_use",
        id: uuid,
        name: "AskUserQuestion",
        input: {
          questions: [{ question, header: "Approval", options: [{ label: "Approve" }, { label: "Reject" }] }],
        },
      },
    ],
  },
});
const textMsg = (uuid: string, text: string): ManagerMessage => ({
  type: "assistant",
  uuid,
  message: { content: [{ type: "text", text }] },
});
const optionsMsg = (uuid: string) =>
  textMsg(uuid, `${MANAGER_QUESTION_MARKER}\nShip 12?\n1. Yes, merge it\n2. No, wait\nAnswer with a number.`);
/** A herdr fake whose readPane answers `screen` (the menu screen). */
function screenHerdr(panes: HerdrPane[], screen: string) {
  const h = recordingHerdr(panes);
  h.port.readPane = async () => screen;
  return h;
}
const sessionOpts = (herdr: HerdrPort, msgs: ManagerMessage[]) => ({
  herdr,
  readMessages: (async (sid: string) => (sid === SID_A ? msgs : [])) as ReadMessages,
});

describe("pick, menu answer and review file with a session key (435)", () => {
  it("types the pinned option's reply to a waiting session manager, found again by its session", async () => {
    const root = project();
    scope(root, "101", { name: "mgr", sid: SID_A, at: "2026-12-01T10:00:00.000Z" }, "Do it");
    const p = pane({ cwd: root, sessionId: SID_A, title: "mgr", agentStatus: "idle" });
    const h = recordingHerdr([p]);
    const key = sessionManagerKey(root, SID_A);
    const now = () => new Date("2026-12-27T10:00:00.000Z");
    const r = await pickManagerOption(key, "a1", 2, sessionOpts(h.port, [optionsMsg("a1")]), now);
    expect(r).toEqual({ ok: true, reply: "2. No, wait", sentAt: "2026-12-27T10:00:00.000Z" });
    expect(h.calls).toEqual([["prompt", p.paneId, "2. No, wait"]]);
  });

  it("a manager with no task can take a pick while it waits", async () => {
    const root = project();
    stored(root, SID_B, "Release Captain", "manager");
    const p = pane({ cwd: root, sessionId: SID_B, agentStatus: "idle" });
    const h = recordingHerdr([p]);
    const opts = {
      herdr: h.port,
      readMessages: (async (sid: string) => (sid === SID_B ? [optionsMsg("a1")] : [])) as ReadMessages,
    };
    const r = await pickManagerOption(sessionManagerKey(root, SID_B), "a1", 1, opts);
    expect(r).toMatchObject({ ok: true, reply: "1. Yes, merge it" });
    expect(h.calls).toEqual([["prompt", p.paneId, "1. Yes, merge it"]]);
  });

  it("refuses a pick with a session key while working, on a changed question, or on a missing option, typing nothing", async () => {
    const root = project();
    scope(root, "101", { name: "mgr", sid: SID_A, at: "2026-12-01T10:00:00.000Z" });
    const key = sessionManagerKey(root, SID_A);
    const working = recordingHerdr([pane({ cwd: root, sessionId: SID_A, agentStatus: "working" })]);
    expect(await pickManagerOption(key, "a1", 1, sessionOpts(working.port, [optionsMsg("a1")]))).toMatchObject({
      ok: false,
      reason: "working",
    });
    const waiting = recordingHerdr([pane({ cwd: root, sessionId: SID_A, agentStatus: "idle" })]);
    const opts = sessionOpts(waiting.port, [optionsMsg("a1")]);
    expect(await pickManagerOption(key, "a9", 1, opts)).toMatchObject({ ok: false, reason: "changed" });
    expect(await pickManagerOption(key, "a1", 3, opts)).toMatchObject({ ok: false, reason: "changed" });
    expect(waiting.calls).toEqual([]);
    expect(working.calls).toEqual([]);
  });

  it("refuses a pick with a session key when the session leaves its pane during the transcript read, typing nothing", async () => {
    const root = project();
    scope(root, "101", { name: "mgr", sid: SID_A, at: "2026-12-01T10:00:00.000Z" });
    const panes = [pane({ cwd: root, sessionId: SID_A, agentStatus: "idle" })];
    const h = recordingHerdr(panes);
    const swapped = async () => {
      panes[0] = { ...panes[0], sessionId: SID_B };
      return [optionsMsg("a1")];
    };
    const r = await pickManagerOption(sessionManagerKey(root, SID_A), "a1", 1, {
      herdr: h.port,
      readMessages: (async () => swapped()) as ReadMessages,
    });
    expect(r).toMatchObject({ ok: false, reason: "not-live" });
    expect(h.calls).toEqual([]);
  });

  it("answers an approval menu of a session manager: Approve sends 1 while it is blocked", async () => {
    const root = project();
    scope(root, "101", { name: "mgr", sid: SID_A, at: "2026-12-01T10:00:00.000Z" });
    const h = screenHerdr([pane({ cwd: root, sessionId: SID_A, agentStatus: "blocked" })], APPROVAL_SCREEN_435);
    const r = await answerManagerMenu(
      sessionManagerKey(root, SID_A),
      "approve",
      APPROVAL_SCREEN_435,
      sessionOpts(h.port, [askApproval("q1", MARKED_101)])
    );
    expect(r).toEqual({ ok: true, kind: "approval", button: "approve" });
    expect(h.calls).toEqual([["keys", expect.any(String), ["1"]]]);
  });

  it("refuses menu answers with a session key when working, on a wrong button, or on a changed screen, with no keys", async () => {
    const root = project();
    scope(root, "101", { name: "mgr", sid: SID_A, at: "2026-12-01T10:00:00.000Z" });
    const key = sessionManagerKey(root, SID_A);
    const msgs = [askApproval("q1", MARKED_101)];
    const working = screenHerdr([pane({ cwd: root, sessionId: SID_A, agentStatus: "working" })], APPROVAL_SCREEN_435);
    expect(await answerManagerMenu(key, "approve", APPROVAL_SCREEN_435, sessionOpts(working.port, msgs))).toMatchObject(
      {
        ok: false,
        reason: "not-blocked",
      }
    );
    const blocked = screenHerdr([pane({ cwd: root, sessionId: SID_A, agentStatus: "blocked" })], APPROVAL_SCREEN_435);
    const opts = sessionOpts(blocked.port, msgs);
    expect(await answerManagerMenu(key, "allow", APPROVAL_SCREEN_435, opts)).toMatchObject({
      ok: false,
      reason: "wrong-button",
    });
    const moved = APPROVAL_SCREEN_435.replace("Approve the review", "Approve the other review");
    expect(await answerManagerMenu(key, "approve", moved, opts)).toMatchObject({
      ok: false,
      reason: "changed",
    });
    expect(working.calls).toEqual([]);
    expect(blocked.calls).toEqual([]);
  });

  it("opens the review file of the task the session's pending approval names", async () => {
    const root = project();
    scope(root, "101", { name: "mgr", sid: SID_A, at: "2026-12-01T10:00:00.000Z" });
    const wt101 = path.join(tmp, "alpha-task-101", ".claude", "maestro-tasks");
    fs.mkdirSync(wt101, { recursive: true });
    const review = path.join(wt101, "101-task-101.review.md");
    fs.writeFileSync(review, "# review\n");
    const h = recordingHerdr([pane({ cwd: root, sessionId: SID_A, agentStatus: "blocked" })]);
    const r = await managerReviewFile(
      sessionManagerKey(root, SID_A),
      sessionOpts(h.port, [askApproval("q1", MARKED_101)])
    );
    expect(r).toEqual({ ok: true, path: review });
  });

  it("refuses a review file with a session key whose pending question is not an approval", async () => {
    const root = project();
    scope(root, "101", { name: "mgr", sid: SID_A, at: "2026-12-01T10:00:00.000Z" });
    const h = recordingHerdr([pane({ cwd: root, sessionId: SID_A })]);
    expect(
      await managerReviewFile(sessionManagerKey(root, SID_A), sessionOpts(h.port, [textMsg("t1", "Plain status")]))
    ).toMatchObject({ ok: false, reason: "none" });
  });
});

describe("herdr down and key refusals (435)", () => {
  const down = (): HerdrPort => ({
    ...recordingHerdr([]).port,
    listPanes: async () => {
      throw new Error("herdr down");
    },
  });

  it("with herdr unavailable, a lone-task session loads not running and a no-task key is refused as unknown", async () => {
    const root = project();
    scope(root, "101", { name: "mgr", sid: SID_A, at: "2026-12-01T10:00:00.000Z" });
    stored(root, SID_B, "maestro-mgr-1c6f2e4b", "manager");
    const opts = { herdr: down(), readMessages: none };
    const page = await loadManagerPage(sessionManagerKey(root, SID_A), opts);
    expect(page.ok && page.page).toMatchObject({
      herdr: "unavailable",
      live: false,
      canReply: false,
      tasks: [{ number: "101" }],
    });
    expect(await loadManagerPage(sessionManagerKey(root, SID_B), opts)).toMatchObject({ ok: false, reason: "unknown" });
  });

  it("refuses a session key whose session id is malformed, and one whose root is a linked worktree", async () => {
    const root = project();
    scope(root, "101", { name: "mgr", sid: SID_A, at: "2026-12-01T10:00:00.000Z" });
    const h = recordingHerdr([pane({ cwd: root, sessionId: SID_A })]);
    const opts = { herdr: h.port, readMessages: none };
    expect(await loadManagerPage(`${root}#session:not-a-uuid`, opts)).toMatchObject({ ok: false, reason: "unknown" });
    const linked = path.join(tmp, "alpha-wt");
    fs.mkdirSync(linked, { recursive: true });
    fs.writeFileSync(path.join(linked, ".git"), `gitdir: ${path.join(root, ".git", "worktrees", "wt1")}\n`);
    fs.mkdirSync(path.join(root, ".git", "worktrees", "wt1"), { recursive: true });
    expect(await loadManagerPage(sessionManagerKey(linked, SID_A), opts)).toMatchObject({
      ok: false,
      reason: "unknown",
    });
    expect(h.calls).toEqual([]);
  });

  it("a no-task live session gets completions for its project", async () => {
    const root = project();
    stored(root, SID_B, "Release Captain", "manager");
    const h = recordingHerdr([pane({ cwd: root, sessionId: SID_B })]);
    expect(
      await loadManagerCompletions(sessionManagerKey(root, SID_B), { bundledAgentsDir: null, herdr: h.port })
    ).toMatchObject({
      ok: true,
      projectRoot: root,
    });
  });
});

describe("loneTaskTitle (435)", () => {
  it("reads the first heading of a task file, else falls back to the file name", () => {
    const root = project();
    const dir = path.join(root, ".claude", "maestro-tasks");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "101-titled.md"), "intro\n# Real title  \nbody\n");
    fs.writeFileSync(path.join(dir, "102-untitled.md"), "no heading here\n");
    expect(loneTaskTitle(root, "101-titled.md", "task:101")).toBe("Real title");
    expect(loneTaskTitle(root, "102-untitled.md", "task:102")).toBe("102-untitled.md");
    expect(loneTaskTitle(root, "103-missing.md", "task:103")).toBe("103-missing.md");
  });

  it("never reads a task name with a path part or without .md, and names with no task fall back to the slug", () => {
    const root = project();
    const dir = path.join(root, ".claude", "maestro-tasks");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(root, ".claude", "secret.md"), "# Leaked\n");
    fs.writeFileSync(path.join(dir, "104-plain.txt"), "# Not a task\n");
    expect(loneTaskTitle(root, "../secret.md", "task:104")).toBe("../secret.md");
    expect(loneTaskTitle(root, "sub/104-x.md", "task:104")).toBe("sub/104-x.md");
    expect(loneTaskTitle(root, "104-plain.txt", "task:104")).toBe("104-plain.txt");
    expect(loneTaskTitle(root, null, "task:104")).toBe("task:104");
  });
});
