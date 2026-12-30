// `442` (q006): the launcher's first prompt is "Launch prompt" (never the user's; the same command anywhere else, or
// first in a cut Docker read, is "sender not confirmed"), and a worker pane that is the manager's own is refused for a
// host and a Docker worker. Real epic state, real transcript files under a temp CLAUDE_CONFIG_DIR read by the SDK's own
// readers, a fake herdr (HerdrPort) and a temp HOME for a Docker worker's kept folder. Unit only, no Electron.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { addWorker, createEpic, setManager } from "../../src/core/epics.js";
import {
  readMessagesFromEntries,
  readStoredMessages,
  readTranscriptEntries,
  storedTranscriptStamp,
} from "../../src/core/agent-sdk.js";
import { cachedChainReader } from "../../src/core/manager-absorbed.js";
import { managerKey, type ManagerMessage, type ReadMessages } from "../../src/core/managers.js";
import type { HerdrPane, HerdrPort } from "../../src/core/herdr-client.js";
import {
  WORKER_PANE_REFUSALS,
  focusWorker,
  launchPromptCheck,
  loadManagerWorkers,
  loadWorkerConversation,
  workerConversationEntries,
  type WorkerConversationOptions,
} from "../../src/core/worker-conversation.js";
import { workerTranscriptDir } from "../../src/core/worker-runtime.js";
import { splitEventPanes } from "../../src/core/managers-live-updates.js";

type Entry = Record<string, unknown>;
const SID = "5a1f0c2e-7b3d-4e8a-9c61-0d2e4f6a8b10"; // the manager's session
const SID_HOST = "6b2a1d3f-8c4e-4f9b-8d72-1e3f5a7b9c21"; // the host worker's session
const SID_DOCK = "7c3b2e4a-9d5f-4a0c-9e83-2f4a6b8c9d32"; // the Docker worker's kept session
const ts = "2026-12-29T18:31:45.102Z";
const MANAGER_PANE = "w1:p1";
const HOST_PANE = "w1:p2";
const DOCK_PANE = "w1:p3";
const ELSE_PANE = "w1:p9";
const LAUNCH = "/maestro .claude/maestro-tasks/10-x.md";
const DOCK_LAUNCH = "/maestro .claude/maestro-tasks/11-y.md";

const common = (sid: string): Entry => ({ isSidechain: false, sessionId: sid, userType: "external", timestamp: ts });
const userText = (sid: string, uuid: string, parent: string | null, text: string): Entry => ({
  ...common(sid),
  parentUuid: parent,
  type: "user",
  uuid,
  message: { role: "user", content: text },
});
const said = (sid: string, uuid: string, parent: string | null, text: string): Entry => ({
  ...common(sid),
  parentUuid: parent,
  type: "assistant",
  uuid,
  message: { id: "msg_" + uuid, role: "assistant", content: [{ type: "text", text }] },
});

let tmp = "";
let saved: string | undefined;
let root = "";
let home = "";
let key = "";

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-442-q006-"));
  saved = process.env.CLAUDE_CONFIG_DIR;
  process.env.CLAUDE_CONFIG_DIR = path.join(tmp, "cfg");
  home = path.join(tmp, "home");
  fs.mkdirSync(home, { recursive: true });
  root = project(path.join(tmp, "alpha"));
  createEpic(root, "billing", { goal: "g" });
  setManager(root, "billing", "bill-mgr", SID);
  key = managerKey(root, "billing");
  addWorker(root, "billing", "w-host", "10-x.md", HOST_PANE, { runtime: "host", manager_approval: false });
  addWorker(root, "billing", "w-dock", "11-y.md", DOCK_PANE, { runtime: "docker", manager_approval: false });
});
afterEach(() => {
  if (saved === undefined) delete process.env.CLAUDE_CONFIG_DIR;
  else process.env.CLAUDE_CONFIG_DIR = saved;
  fs.rmSync(tmp, { recursive: true, force: true });
});

function project(dir: string): string {
  fs.mkdirSync(path.join(dir, ".git"), { recursive: true });
  return fs.realpathSync(dir);
}
function transcriptOf(dir: string, sid: string): string {
  const folder = path.join(
    process.env.CLAUDE_CONFIG_DIR as string,
    "projects",
    fs.realpathSync(dir).replace(/[^a-zA-Z0-9]/g, "-")
  );
  fs.mkdirSync(folder, { recursive: true });
  return path.join(folder, sid + ".jsonl");
}
function writeHost(entries: Entry[], sid = SID_HOST): void {
  fs.writeFileSync(transcriptOf(root, sid), entries.map((e) => JSON.stringify(e)).join("\n") + "\n");
}
function keptDir(name: string): string {
  return workerTranscriptDir(home, root, name);
}
function writeKept(name: string, entries: Entry[], sid = SID_DOCK): void {
  fs.mkdirSync(keptDir(name), { recursive: true });
  fs.writeFileSync(path.join(keptDir(name), sid + ".jsonl"), entries.map((e) => JSON.stringify(e)).join("\n") + "\n");
}
function panes(extra: HerdrPane[] = []): HerdrPane[] {
  return [
    { paneId: MANAGER_PANE, agentStatus: "idle", title: "mgr", sessionId: SID, cwd: root },
    { paneId: HOST_PANE, agentStatus: "working", title: "host", sessionId: SID_HOST, cwd: root },
    ...extra,
  ];
}
function herdr(list: HerdrPane[] | null = panes()): HerdrPort {
  const refuse = async () => ({ ok: false as const, error: "unused" });
  return {
    listPanes: async () => list,
    readPane: async () => "",
    promptAgent: refuse,
    sendKeys: refuse,
    focusPane: async () => ({ ok: true as const }),
  } as unknown as HerdrPort;
}
function options(over: Partial<WorkerConversationOptions> = {}): WorkerConversationOptions {
  return {
    herdr: herdr(),
    readMessages: readStoredMessages as unknown as ReadMessages,
    readEntries: readMessagesFromEntries,
    home,
    readChain: cachedChainReader(readTranscriptEntries, storedTranscriptStamp, { unclear: true }),
    ...over,
  };
}
function rowsOf(entries: Array<{ kind: string; text?: string }>): Array<[string, string]> {
  return entries.map((e) => [e.kind, e.text ?? ""]);
}
const expectUnreadable = (res: Awaited<ReturnType<typeof loadWorkerConversation>>, refusal: string) => {
  if (!res.ok) throw new Error("expected a tab, got: " + res.message);
  expect(res.conversation.readable).toBe(false);
  expect(res.conversation.unreadableReason).toBe("No readable conversation: " + refusal + ".");
  expect(res.conversation.entries).toEqual([]);
  expect(res.conversation.canFocus).toBe(false);
  expect(res.conversation.focusBlockedReason).toBe('"Open in herdr" is off: ' + refusal + ".");
};

// ── the launcher's first prompt ──────────────────────────────────────────────────────────────────

describe("launch prompt (442, q006): a Docker worker", () => {
  it("the first prompt of the kept session is 'launch-prompt'; the same command later is 'unattributed', never the user's", async () => {
    writeKept("w-dock", [
      userText(SID_DOCK, "l1", null, DOCK_LAUNCH),
      said(SID_DOCK, "a1", "l1", "Working."),
      userText(SID_DOCK, "l2", "a1", DOCK_LAUNCH),
    ]);
    const res = await loadWorkerConversation(key, "w-dock", options({ herdr: herdr(panes()) }));
    if (!res.ok) throw new Error("no tab");
    expect(res.conversation.readable).toBe(true);
    const rows = rowsOf(res.conversation.entries as Array<{ kind: string; text?: string }>);
    expect(rows).toEqual([
      ["launch-prompt", DOCK_LAUNCH],
      ["worker", "Working."],
      ["unattributed", DOCK_LAUNCH],
    ]);
    expect(res.conversation.entries.some((e) => e.kind === "user")).toBe(false);
  });

  it("the recorded form of the command (Claude Code's command tags) as the first prompt is 'launch-prompt'", async () => {
    const recorded =
      "<command-message>maestro is running…</command-message>\n<command-name>/maestro</command-name>\n<command-args>.claude/maestro-tasks/11-y.md</command-args>";
    writeKept("w-dock", [userText(SID_DOCK, "r1", null, recorded), said(SID_DOCK, "a1", "r1", "Working.")]);
    const res = await loadWorkerConversation(key, "w-dock", options());
    if (!res.ok) throw new Error("no tab");
    expect(rowsOf(res.conversation.entries as Array<{ kind: string; text?: string }>)[0]).toEqual([
      "launch-prompt",
      DOCK_LAUNCH,
    ]);
  });

  it("a cut (truncated) Docker read never shows the first row as 'launch-prompt': its start is not the session's", () => {
    const messages = [
      { type: "user", uuid: "x", message: { role: "user", content: DOCK_LAUNCH } },
    ] as unknown as ManagerMessage[];
    expect(launchPromptCheck(messages, "11-y.md", false).firstIsLaunch).toBe(true);
    expect(launchPromptCheck(messages, "11-y.md", true).firstIsLaunch).toBe(false);
  });

  it("the same command for another task, or with extra text, is not the launch prompt", async () => {
    writeKept("w-dock", [
      userText(SID_DOCK, "o1", null, "/maestro .claude/maestro-tasks/99-other.md"),
      userText(SID_DOCK, "o2", "o1", DOCK_LAUNCH + " and more"),
    ]);
    const res = await loadWorkerConversation(key, "w-dock", options());
    if (!res.ok) throw new Error("no tab");
    const kinds = res.conversation.entries.map((e) => e.kind);
    expect(kinds).not.toContain("launch-prompt");
    expect(kinds).not.toContain("unattributed");
  });
});

describe("launch prompt (442, q006): a host worker", () => {
  it("the first prompt of the host session is 'launch-prompt'; the same command later is 'unattributed', never the user's", async () => {
    writeHost([
      userText(SID_HOST, "h1", null, LAUNCH),
      said(SID_HOST, "ha1", "h1", "Working."),
      userText(SID_HOST, "h2", "ha1", LAUNCH),
    ]);
    const res = await loadWorkerConversation(key, "w-host", options());
    if (!res.ok) throw new Error("no tab");
    expect(res.conversation.readable).toBe(true);
    const rows = rowsOf(res.conversation.entries as Array<{ kind: string; text?: string }>);
    expect(rows).toEqual([
      ["launch-prompt", LAUNCH],
      ["worker", "Working."],
      ["unattributed", LAUNCH],
    ]);
  });

  it("with no task recorded for the worker nothing is a launch prompt", () => {
    const entries = workerConversationEntries(
      [{ kind: "user", id: "x", text: LAUNCH }],
      launchPromptCheck([], null, false)
    );
    expect(entries).toEqual([{ kind: "user", id: "x", text: LAUNCH }]);
  });
});

// ── a worker pane that is the manager's own ──────────────────────────────────────────────────────

describe("manager's own pane (442, q006): refused for a host worker", () => {
  it("a recorded pane that is the manager's live pane: no readable conversation, Open in herdr off, focus refused", async () => {
    addWorker(root, "billing", "w-mgr", "12-m.md", MANAGER_PANE, { runtime: "host", manager_approval: false });
    const res = await loadWorkerConversation(key, "w-mgr", options());
    expectUnreadable(res, WORKER_PANE_REFUSALS["manager-pane"]);
    expect(res.ok && res.conversation.unreadableReason).toBe(
      "No readable conversation: its recorded herdr pane is the manager's own pane."
    );
    const focus = await focusWorker(key, "w-mgr", herdr());
    expect(focus).toMatchObject({ ok: false, reason: "not-live" });
  });

  it("a pane (another id) that carries the manager's session is refused", async () => {
    addWorker(root, "billing", "w-sess", "12-s.md", ELSE_PANE, { runtime: "host", manager_approval: false });
    const list = panes([{ paneId: ELSE_PANE, agentStatus: "working", title: "x", sessionId: SID, cwd: root }]);
    const res = await loadWorkerConversation(key, "w-sess", options({ herdr: herdr(list) }));
    expectUnreadable(res, WORKER_PANE_REFUSALS["manager-pane"]);
  });

  it("with the manager's pane gone, a pane carrying the recorded manager session is still refused", async () => {
    addWorker(root, "billing", "w-rec", "12-r.md", ELSE_PANE, { runtime: "host", manager_approval: false });
    const list = [{ paneId: ELSE_PANE, agentStatus: "working", title: "x", sessionId: SID, cwd: root }];
    const res = await loadWorkerConversation(key, "w-rec", options({ herdr: herdr(list) }));
    expectUnreadable(res, WORKER_PANE_REFUSALS["manager-pane"]);
  });

  it("the manager's own pane is never watched for a worker's stamp, and its event routes to the manager", async () => {
    addWorker(root, "billing", "w-mgr2", "12-m2.md", MANAGER_PANE, { runtime: "host", manager_approval: false });
    const list = await loadManagerWorkers(key, herdr());
    const watched = list.watched.find((w) => w.name === "w-mgr2");
    expect(watched).toBeDefined();
    expect(watched?.sessionId).toBeNull();
    expect(watched?.cwd).toBeNull();
    const split = splitEventPanes([MANAGER_PANE], [MANAGER_PANE], () => [{ name: "w-mgr2" }]);
    expect(split.managers).toEqual([MANAGER_PANE]);
    expect(split.workers).toEqual([]);
  });
});

describe("manager's own pane (442, q006): refused for a Docker worker too", () => {
  it("a Docker worker recorded on the manager's live pane reads no kept transcript", async () => {
    addWorker(root, "billing", "w-mgrdock", "13-d.md", MANAGER_PANE, { runtime: "docker", manager_approval: false });
    writeKept("w-mgrdock", [userText(SID_DOCK, "k1", null, "Some kept text.")]);
    const res = await loadWorkerConversation(key, "w-mgrdock", options());
    expectUnreadable(res, WORKER_PANE_REFUSALS["manager-pane"]);
  });

  it("a Docker worker whose pane carries the manager's session is refused too", async () => {
    addWorker(root, "billing", "w-sessdock", "13-e.md", ELSE_PANE, { runtime: "docker", manager_approval: false });
    writeKept("w-sessdock", [userText(SID_DOCK, "k2", null, "Some kept text.")]);
    const list = panes([{ paneId: ELSE_PANE, agentStatus: "idle", title: "x", sessionId: SID, cwd: root }]);
    const res = await loadWorkerConversation(key, "w-sessdock", options({ herdr: herdr(list) }));
    expectUnreadable(res, WORKER_PANE_REFUSALS["manager-pane"]);
  });

  it("a Docker worker on another, unrelated pane is still read (no false refusal)", async () => {
    writeKept("w-dock", [userText(SID_DOCK, "ok1", null, "Still readable."), said(SID_DOCK, "ok2", "ok1", "Yes.")]);
    const res = await loadWorkerConversation(key, "w-dock", options());
    expect(res.ok && res.conversation.readable).toBe(true);
    // the pane DOCK_PANE is not in this live list (pane gone), so the reason is the pane's, not the manager's
    expect(res.ok && res.conversation.focusBlockedReason).not.toContain("manager's own");
    expect(res.ok && res.conversation.focusBlockedReason).toContain(WORKER_PANE_REFUSALS["pane-gone"]);
  });
});
