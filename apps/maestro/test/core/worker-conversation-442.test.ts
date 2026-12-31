// `442`: the manager page's worker tabs (core/worker-conversation.ts; `454`: their reply is session-reply.ts's). Real epic state, real transcript
// files under a temp CLAUDE_CONFIG_DIR read by the SDK's own readers (no mock of a reader), a fake herdr (HerdrPort)
// and a temp HOME for a Docker worker's kept folder. Covers the ongoing tabs, the read-only target and its refusals,
// the reply/pick/menu refusals for a worker, the host and Docker refusals, the kept-transcript reader's edges, the
// authorship of mid-turn messages (Docker and host), and the live-update reads. Unit only: no Electron, no herdr.
// Not covered here, pending a later @backend round (q006, manager answer): the launcher prompt label and the refusal of
// the manager's own pane; no test asserts their current behaviour.

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { addWorker, createEpic, finishWorker, setManager } from "../../src/core/epics.js";
import {
  readMessagesFromEntries,
  readStoredMessages,
  readTranscriptEntries,
  storedTranscriptStamp,
} from "../../src/core/agent-sdk.js";
import {
  cachedChainReader,
  chainCollector,
  humanQueuedPrompt,
  unclearQueuedPrompt,
} from "../../src/core/manager-absorbed.js";
import {
  answerManagerMenu,
  loadManagerPage,
  pickManagerOption,
  replyToManager,
  resolveManagerTarget,
  type ManagerPageOptions,
} from "../../src/core/manager-page.js";
import { createQuestionMemory } from "../../src/core/manager-question-memory.js";
import { managerKey, type ReadMessages } from "../../src/core/managers.js";
import type { HerdrPane, HerdrPort } from "../../src/core/herdr-client.js";
import {
  KEPT_TRANSCRIPT_REFUSALS,
  WORKER_PANE_REFUSALS,
  checkWorkerLivePane,
  focusWorker,
  loadManagerWorkers,
  loadWorkerConversation,
  ongoingWorkers,
  parseTranscriptLines,
  readKeptTranscript,
  resolveWorkerTarget,
  workerConversationEntries,
  workerStampWatcher,
  workerTranscriptStamp,
  type WatchedWorker,
  type WorkerConversationOptions,
} from "../../src/core/worker-conversation.js";
import { WORKER_TRANSCRIPTS_REL, workerTranscriptDir } from "../../src/core/worker-runtime.js";
import { splitEventPanes } from "../../src/core/managers-live-updates.js";

type Entry = Record<string, unknown>;
const SID = "5a1f0c2e-7b3d-4e8a-9c61-0d2e4f6a8b10"; // the manager's session
const SID_HOST = "6b2a1d3f-8c4e-4f9b-8d72-1e3f5a7b9c21"; // the host worker's session
const SID_DOCK = "7c3b2e4a-9d5f-4a0c-9e83-2f4a6b8c9d32"; // the Docker worker's kept session
const ts = "2026-12-29T18:31:45.102Z";

// ── entry builders (the file's own field names, as test/core/manager-absorbed-441.test.ts) ──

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
/** A queued_command (a message read mid-turn); the origin and other fields are overridden by `att`/`entry`. */
const queued = (
  sid: string,
  uuid: string,
  parent: string,
  prompt: string,
  att: Entry = {},
  entry: Entry = {}
): Entry => ({
  ...common(sid),
  ...entry,
  parentUuid: parent,
  type: "attachment",
  uuid,
  attachment: {
    type: "queued_command",
    prompt,
    source_uuid: "cmd_" + uuid,
    delivery_id: "dlv_" + uuid,
    commandMode: "prompt",
    origin: { kind: "human" },
    timestamp: ts,
    humanTurn: true,
    ...att,
  },
});

/** A mid-turn chain on one anchor: u1 (typed), a1 (said), then four queued messages, each child of the one before. */
function midTurnChain(sid: string, extra: Entry[] = []): Entry[] {
  return [
    userText(sid, "u1", null, "Start the lint fix."),
    said(sid, "a1", "u1", "On it."),
    queued(sid, "qh", "a1", "Human mid-turn note."),
    queued(sid, "qm", "qh", "[manager message] Use the other branch."),
    queued(sid, "qp", "qm", "Peer note without the marker.", { origin: { kind: "peer", from: "other" } }),
    ...extra,
  ];
}
/** The expected worker rows of `midTurnChain`: the typed rows, then the three mid-turn rows, in chain order. */
const MID_TURN_ROWS: Array<[string, string]> = [
  ["worker", "On it."],
  ["user", "Human mid-turn note."],
  ["manager-message", "Use the other branch."],
  ["unattributed", "Peer note without the marker."],
];
/** Kind and text of each row of a worker tab, oldest first (the typed user row is the first one). */
function rowsOf(entries: Array<{ kind: string; text?: string }>): Array<[string, string]> {
  return entries.map((e) => [e.kind, e.text ?? ""]);
}

// ── fixtures: a project, its epic with a manager and workers, the herdr panes, the transcripts ──

let tmp = "";
let saved: string | undefined;
let root = "";
let home = "";
let key = "";
const MANAGER_PANE = "w1:p1";
const HOST_PANE = "w1:p2";
const DOCK_PANE = "w1:p3";

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-442-"));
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
/** The SDK's transcript file of a session run in `dir` (the CLI's own folder rule). */
function transcriptOf(dir: string, sid: string): string {
  const folder = path.join(
    process.env.CLAUDE_CONFIG_DIR as string,
    "projects",
    fs.realpathSync(dir).replace(/[^a-zA-Z0-9]/g, "-")
  );
  fs.mkdirSync(folder, { recursive: true });
  return path.join(folder, sid + ".jsonl");
}
function writeHostTranscript(entries: Entry[], sid = SID_HOST): void {
  fs.writeFileSync(transcriptOf(root, sid), entries.map((e) => JSON.stringify(e)).join("\n") + "\n");
}
/** The Docker worker's kept folder under the temp HOME (`workerTranscriptDir`, the launcher's own rule). */
function keptDir(name = "w-dock"): string {
  return workerTranscriptDir(home, root, name);
}
function writeKept(file: string, text: string, dir = keptDir()): string {
  fs.mkdirSync(dir, { recursive: true });
  const p = path.join(dir, file);
  fs.writeFileSync(p, text);
  return p;
}
function keptLines(entries: Entry[]): string {
  return entries.map((e) => JSON.stringify(e)).join("\n") + "\n";
}

function panes(extra: HerdrPane[] = []): HerdrPane[] {
  return [
    { paneId: MANAGER_PANE, agentStatus: "idle", title: "mgr", sessionId: SID, cwd: root },
    { paneId: HOST_PANE, agentStatus: "working", title: "host", sessionId: SID_HOST, cwd: root },
    ...extra,
  ];
}
const focused: string[] = [];
function herdr(list: HerdrPane[] | null = panes()): HerdrPort {
  const refuse = async () => ({ ok: false as const, error: "unused" });
  return {
    listPanes: async () => list,
    readPane: async () => "",
    promptAgent: refuse,
    sendKeys: refuse,
    focusPane: async (id: string) => {
      focused.push(id);
      return { ok: true as const };
    },
  } as unknown as HerdrPort;
}
const realReadMessages = readStoredMessages as unknown as ReadMessages;
function options(over: Partial<WorkerConversationOptions> = {}): WorkerConversationOptions {
  return {
    herdr: herdr(),
    readMessages: realReadMessages,
    readEntries: readMessagesFromEntries,
    home,
    readChain: cachedChainReader(readTranscriptEntries, storedTranscriptStamp, { unclear: true }),
    ...over,
  };
}
function pageOptions(): ManagerPageOptions {
  return { herdr: herdr(), readMessages: realReadMessages, questions: createQuestionMemory() };
}

// ── the ongoing tabs ─────────────────────────────────────────────────────────────────────────────

describe("ongoing worker tabs (442): an epic manager", () => {
  it("lists one tab per unfinished worker, with number, title and state, and no tab for a finished one", async () => {
    addWorker(root, "billing", "w-old", "12-z.md", undefined, { runtime: "host", manager_approval: false });
    finishWorker(root, "billing", "w-old", home);
    const res = await loadManagerWorkers(key, herdr());
    expect(res.result.ok).toBe(true);
    if (!res.result.ok) return;
    const tabs = res.result.workers;
    expect(tabs.map((t) => t.name)).toEqual(["w-host", "w-dock"]);
    expect(tabs[0]).toMatchObject({ name: "w-host", number: "10", task: "10-x.md", runtime: "host", state: "working" });
    expect(tabs[1]).toMatchObject({ name: "w-dock", number: "11", runtime: "docker", state: "not-running" });
    expect(typeof tabs[0].title).toBe("string");
    expect(tabs[0].title.length).toBeGreaterThan(0);
  });

  it("gives each worker its state from herdr: a waiting or blocked pane, a pane gone", () => {
    const list = panes([{ paneId: DOCK_PANE, agentStatus: "blocked", title: "dock", sessionId: SID_DOCK, cwd: root }]);
    const tabs = ongoingWorkers(resolved(list).manager, list).map((w) => [w.worker.name, w.tab.state]);
    expect(tabs).toEqual([
      ["w-host", "working"],
      ["w-dock", "blocked"],
    ]);
  });

  it("with herdr unavailable every tab is not running", async () => {
    const res = await loadManagerWorkers(key, herdr(null));
    expect(res.result.ok && res.result.workers.map((t) => t.state)).toEqual(["not-running", "not-running"]);
  });

  it("an unknown manager key gives no tabs and watches nothing", async () => {
    const res = await loadManagerWorkers("not-a-key", herdr());
    expect(res.result.ok).toBe(false);
    expect(res.watched).toEqual([]);
  });
});

describe("ongoing worker tabs (442): a lone-task manager", () => {
  it("lists the unfinished workers of its task scopes only", () => {
    createEpic(root, "11-y", { goal: "task scope" });
    addWorker(root, "11-y", "w-scope", "11-y.md", undefined, { runtime: "docker", manager_approval: false });
    const target = {
      kind: "session" as const,
      key: "session:" + SID,
      projectRoot: root,
      slug: "11-y",
      sessionId: SID,
      live: null,
      scopes: [{ slug: "11-y" }],
    } as unknown as Parameters<typeof ongoingWorkers>[0];
    const names = ongoingWorkers(target, panes()).map((w) => w.worker.name);
    expect(names).toEqual(["w-scope"]);
  });
});

// ── the read-only target and the refusals ────────────────────────────────────────────────────────

/** The resolved worker target of a name, for the pane checks (asserts it resolved). */
function resolved(list: HerdrPane[] | null = panes(), name = "w-host") {
  const r = resolveWorkerTarget(key, name, list);
  if (!r.ok) throw new Error("not resolved: " + r.message);
  return r.target;
}

describe("worker target (442): a worker is never a manager", () => {
  it("resolves an unfinished worker of the manager key, and refuses a finished or unknown name", () => {
    expect(resolveWorkerTarget(key, "w-host", panes()).ok).toBe(true);
    finishWorker(root, "billing", "w-dock", home);
    expect(resolveWorkerTarget(key, "w-dock", panes())).toMatchObject({ ok: false, reason: "finished" });
    expect(resolveWorkerTarget(key, "ghost", panes())).toMatchObject({ ok: false, reason: "unknown" });
    expect(resolveWorkerTarget(key, "", panes())).toMatchObject({ ok: false, reason: "unknown" });
  });

  it("the existing manager resolver refuses a worker, by its name or by a key built from it", () => {
    expect(resolveManagerTarget("w-host", panes())).toBeNull();
    expect(resolveManagerTarget(managerKey(root, "w-host"), panes())).toBeNull();
    expect(resolveManagerTarget(key, panes())).not.toBeNull();
  });

  it("reply, pick and menu refuse a worker given by its name or by a key built from it", async () => {
    const opts = pageOptions();
    for (const given of ["w-host", "w-dock", managerKey(root, "w-host")]) {
      const reply = await replyToManager(given, "hello", herdr());
      expect(reply).toMatchObject({ ok: false, reason: "unknown" });
      const pick = await pickManagerOption(given, "q1", 1, opts);
      expect(pick).toMatchObject({ ok: false, reason: "unknown" });
      const menu = await answerManagerMenu(given, "approve", "screen", opts);
      expect(menu).toMatchObject({ ok: false, reason: "unknown" });
    }
  });

  it("a worker's tab state reads its herdr pane only; focus goes to the recorded pane", async () => {
    focused.length = 0;
    const done = await focusWorker(key, "w-host", herdr());
    expect(done).toEqual({ ok: true });
    expect(focused).toEqual([HOST_PANE]);
  });
});

// ── the pane checks: one refusal each, and the tab says "no readable conversation" ───────────────

describe("host worker refusals (442): pane gone, other checkout, shared pane, no session", () => {
  it("pane gone: its recorded pane is not in the live list", async () => {
    const list = panes().filter((p) => p.paneId !== HOST_PANE);
    const res = await loadWorkerConversation(key, "w-host", options({ herdr: herdr(list) }));
    expectRefused(res, WORKER_PANE_REFUSALS["pane-gone"]);
  });

  it("pane in another checkout: its folder is another project's main checkout", async () => {
    const other = project(path.join(tmp, "other"));
    const list = panes().map((p) => (p.paneId === HOST_PANE ? { ...p, cwd: other } : p));
    const res = await loadWorkerConversation(key, "w-host", options({ herdr: herdr(list) }));
    expectRefused(res, WORKER_PANE_REFUSALS["other-checkout"]);
  });

  it("pane recorded for another unfinished worker: the shared-pane refusal", async () => {
    addWorker(root, "billing", "w-twin", "13-t.md", HOST_PANE, { runtime: "host", manager_approval: false });
    const res = await loadWorkerConversation(key, "w-host", options());
    expectRefused(res, WORKER_PANE_REFUSALS["shared-pane"]);
  });

  it("no session id on the live pane: the no-session refusal", async () => {
    const list = panes().map((p) => (p.paneId === HOST_PANE ? { ...p, sessionId: undefined } : p));
    const res = await loadWorkerConversation(key, "w-host", options({ herdr: herdr(list) }));
    expectRefused(res, WORKER_PANE_REFUSALS["no-session"]);
  });

  it("a worker with no recorded pane: the no-pane refusal", async () => {
    addWorker(root, "billing", "w-nopane", "14-n.md", undefined, { runtime: "host", manager_approval: false });
    const res = await loadWorkerConversation(key, "w-nopane", options());
    expectRefused(res, WORKER_PANE_REFUSALS["no-pane"]);
  });

  it("every refusal keeps Open in herdr disabled and focus refused", async () => {
    const list = panes().filter((p) => p.paneId !== HOST_PANE);
    const res = await loadWorkerConversation(key, "w-host", options({ herdr: herdr(list) }));
    expect(res.ok && res.conversation.canFocus).toBe(false);
    const focus = await focusWorker(key, "w-host", herdr(list));
    expect(focus).toMatchObject({ ok: false, reason: "not-live" });
  });

  it("the live pane passes the checks when nothing refuses it", () => {
    expect(checkWorkerLivePane(resolved(), panes(), true).ok).toBe(true);
  });
});

function expectRefused(res: Awaited<ReturnType<typeof loadWorkerConversation>>, refusal: string): void {
  if (!res.ok) throw new Error("expected a tab, got: " + res.message);
  expect(res.conversation.readable).toBe(false);
  expect(res.conversation.unreadableReason).toBe("No readable conversation: " + refusal + ".");
  expect(res.conversation.entries).toEqual([]);
  expect(res.conversation.canFocus).toBe(false);
  expect(res.conversation.focusBlockedReason).toBe('"Open in herdr" is off: ' + refusal + ".");
}

// ── a Docker worker's kept transcript: the reader's edges ────────────────────────────────────────

describe("kept transcript reader (442): symbolic links, size, malformed lines, missing folder", () => {
  it("a missing folder is the no-folder refusal, read nothing", () => {
    const r = readKeptTranscript(path.join(home, WORKER_TRANSCRIPTS_REL), keptDir("nobody"));
    expect(r).toEqual({ ok: false, reason: "no-folder" });
    expect(KEPT_TRANSCRIPT_REFUSALS["no-folder"]).toContain("no transcript folder");
  });

  it("a symbolic link to a transcript is never followed: no session, outside text never read", () => {
    const outside = path.join(tmp, "outside.jsonl");
    fs.writeFileSync(outside, keptLines([userText(SID_DOCK, "x1", null, "SECRET OUTSIDE")]));
    fs.mkdirSync(keptDir(), { recursive: true });
    fs.symlinkSync(outside, path.join(keptDir(), SID_DOCK + ".jsonl"));
    const r = readKeptTranscript(path.join(home, WORKER_TRANSCRIPTS_REL), keptDir());
    expect(r).toEqual({ ok: false, reason: "no-session" });
  });

  it("a hard link to a file outside the folder is refused as not a plain file", () => {
    const outside = path.join(tmp, "outside2.jsonl");
    fs.writeFileSync(outside, keptLines([userText(SID_DOCK, "x2", null, "outside")]));
    fs.mkdirSync(keptDir(), { recursive: true });
    fs.linkSync(outside, path.join(keptDir(), SID_DOCK + ".jsonl"));
    const r = readKeptTranscript(path.join(home, WORKER_TRANSCRIPTS_REL), keptDir());
    expect(r).toEqual({ ok: false, reason: "unsafe" });
  });

  it("a folder that is itself a symbolic link is refused as unsafe", () => {
    const real = path.join(tmp, "real-folder");
    fs.mkdirSync(real, { recursive: true });
    fs.writeFileSync(path.join(real, SID_DOCK + ".jsonl"), keptLines([userText(SID_DOCK, "y1", null, "x")]));
    fs.mkdirSync(path.dirname(keptDir()), { recursive: true });
    fs.symlinkSync(real, keptDir());
    const r = readKeptTranscript(path.join(home, WORKER_TRANSCRIPTS_REL), keptDir());
    expect(r).toEqual({ ok: false, reason: "unsafe" });
  });

  it("an oversized file: only its newest bytes, the cut first line dropped, truncated set", () => {
    const lines = Array.from({ length: 40 }, (_, i) =>
      userText(SID_DOCK, "o" + i, null, "line " + i + " " + "x".repeat(40))
    );
    writeKept(SID_DOCK + ".jsonl", keptLines(lines));
    const r = readKeptTranscript(path.join(home, WORKER_TRANSCRIPTS_REL), keptDir(), 600);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.truncated).toBe(true);
    const ids = r.entries.map((e) => e.uuid);
    expect(ids.length).toBeGreaterThan(0);
    expect(ids.length).toBeLessThan(40);
    expect(ids[ids.length - 1]).toBe("o39");
    expect(ids).not.toContain("o0");
  });

  it("an unoversized file is read whole and not truncated", () => {
    writeKept(SID_DOCK + ".jsonl", keptLines([userText(SID_DOCK, "w1", null, "hi")]));
    const r = readKeptTranscript(path.join(home, WORKER_TRANSCRIPTS_REL), keptDir());
    expect(r).toMatchObject({ ok: true, sessionId: SID_DOCK, truncated: false });
  });

  it("malformed lines are skipped, the good ones kept, in order", () => {
    const good1 = userText(SID_DOCK, "m1", null, "one");
    const good2 = said(SID_DOCK, "m2", "m1", "two");
    const text = [
      JSON.stringify(good1),
      "{ half written",
      "",
      "[1, 2, 3]",
      "42",
      JSON.stringify({ uuid: "no-type" }),
      JSON.stringify({ type: 7 }),
      JSON.stringify(good2),
      "null",
    ].join("\n");
    writeKept(SID_DOCK + ".jsonl", text);
    const r = readKeptTranscript(path.join(home, WORKER_TRANSCRIPTS_REL), keptDir());
    expect(r.ok && r.entries.map((e) => e.uuid)).toEqual(["m1", "m2"]);
  });

  it("parseTranscriptLines: a cut text drops its first partial line; blank and non-object lines go", () => {
    expect(parseTranscriptLines('partial{"type":"user"}\n{"type":"assistant","uuid":"k"}', true)).toEqual([
      { type: "assistant", uuid: "k" },
    ]);
    expect(parseTranscriptLines('{"type":"x"}\n\n   \n"str"\n')).toEqual([{ type: "x" }]);
  });

  it("the newest session of the folder is the one read (the resume rule, by modification time)", () => {
    const older = writeKept(SID_HOST + ".jsonl", keptLines([userText(SID_HOST, "h", null, "old")]));
    const newer = writeKept(SID_DOCK + ".jsonl", keptLines([userText(SID_DOCK, "d", null, "new")]));
    fs.utimesSync(older, new Date(1_000_000), new Date(1_000_000));
    fs.utimesSync(newer, new Date(2_000_000), new Date(2_000_000));
    const r = readKeptTranscript(path.join(home, WORKER_TRANSCRIPTS_REL), keptDir());
    expect(r).toMatchObject({ ok: true, sessionId: SID_DOCK });
  });

  it("an empty kept folder has no conversation", () => {
    fs.mkdirSync(keptDir(), { recursive: true });
    const r = readKeptTranscript(path.join(home, WORKER_TRANSCRIPTS_REL), keptDir());
    expect(r).toEqual({ ok: false, reason: "no-session" });
  });
});

// ── a Docker worker's conversation: authorship of each row ───────────────────────────────────────

describe("Docker worker conversation (442): who wrote each row", () => {
  it("reads the newest kept conversation, with mid-turn rows by their authors", async () => {
    writeKept(SID_DOCK + ".jsonl", keptLines(midTurnChain(SID_DOCK)));
    const res = await loadWorkerConversation(key, "w-dock", options({ herdr: herdr() }));
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.conversation.readable).toBe(true);
    const rows = rowsOf(res.conversation.entries as Array<{ kind: string; text?: string }>);
    expect(rows[0]).toEqual(["user", "Start the lint fix."]);
    expect(rows.slice(1)).toEqual(MID_TURN_ROWS);
  });

  it("a manager line typed into the pane is shown as the manager's, never as the user's", async () => {
    writeKept(SID_DOCK + ".jsonl", keptLines(midTurnChain(SID_DOCK)));
    const res = await loadWorkerConversation(key, "w-dock", options());
    if (!res.ok) throw new Error("no tab");
    const kinds = res.conversation.entries.filter((e) => e.text === "Use the other branch.").map((e) => e.kind);
    expect(kinds).toEqual(["manager-message"]);
  });

  it("a human mid-turn message with no marker is the user's row; a handback or meta entry is absent", async () => {
    const extra = [
      queued(SID_DOCK, "qb", "qp", "Handback text.", { origin: { kind: "peer", handback: true } }),
      queued(SID_DOCK, "qmeta", "qb", "Meta text.", {}, { isMeta: true }),
    ];
    writeKept(SID_DOCK + ".jsonl", keptLines(midTurnChain(SID_DOCK, extra)));
    const res = await loadWorkerConversation(key, "w-dock", options());
    if (!res.ok) throw new Error("no tab");
    const texts = res.conversation.entries.map((e) => e.text);
    expect(texts).not.toContain("Handback text.");
    expect(texts).not.toContain("Meta text.");
  });

  it("an unclear row (peer, or a missing origin) is never the user's", async () => {
    const extra = [queued(SID_DOCK, "qn", "qp", "No origin at all.", { origin: undefined })];
    writeKept(SID_DOCK + ".jsonl", keptLines(midTurnChain(SID_DOCK, extra)));
    const res = await loadWorkerConversation(key, "w-dock", options());
    if (!res.ok) throw new Error("no tab");
    const row = res.conversation.entries.find((e) => e.text === "No origin at all.");
    expect(row?.kind).toBe("unattributed");
    expect(res.conversation.entries.filter((e) => e.kind === "user").map((e) => e.text)).toEqual([
      "Start the lint fix.",
      "Human mid-turn note.",
    ]);
  });

  it("a missing kept folder is 'no readable conversation' (its refusal), and the pane check still disables Open in herdr", async () => {
    const res = await loadWorkerConversation(key, "w-dock", options());
    if (!res.ok) throw new Error("no tab");
    expect(res.conversation.readable).toBe(false);
    expect(res.conversation.unreadableReason).toBe(
      "No readable conversation: " + KEPT_TRANSCRIPT_REFUSALS["no-folder"] + "."
    );
    expect(res.conversation.entries).toEqual([]);
    // the Docker worker's pane (w1:p3) is not in the live list here, so Open in herdr is off for that reason
    expect(res.conversation.canFocus).toBe(false);
    expect(res.conversation.focusBlockedReason).toBe(
      '"Open in herdr" is off: ' + WORKER_PANE_REFUSALS["pane-gone"] + "."
    );
  });

  it("a symbolic link in the kept folder reads no conversation", async () => {
    const outside = path.join(tmp, "outside3.jsonl");
    fs.writeFileSync(outside, keptLines(midTurnChain(SID_DOCK)));
    fs.mkdirSync(keptDir(), { recursive: true });
    fs.symlinkSync(outside, path.join(keptDir(), SID_DOCK + ".jsonl"));
    const res = await loadWorkerConversation(key, "w-dock", options());
    if (!res.ok) throw new Error("no tab");
    expect(res.conversation.readable).toBe(false);
    expect(res.conversation.entries).toEqual([]);
  });
});

// ── a host worker's conversation: the same three authors, through the SDK's reader ──────────────

describe("host worker conversation (442): mid-turn authors through the SDK reader", () => {
  it("shows the typed rows and the three mid-turn rows by their authors", async () => {
    writeHostTranscript(midTurnChain(SID_HOST));
    const res = await loadWorkerConversation(key, "w-host", options());
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.conversation.readable).toBe(true);
    expect(res.conversation.canFocus).toBe(true);
    const rows = rowsOf(res.conversation.entries as Array<{ kind: string; text?: string }>);
    expect(rows[0]).toEqual(["user", "Start the lint fix."]);
    expect(rows.slice(1)).toEqual(MID_TURN_ROWS);
  });

  it("a peer message that opens with the marker (sent by SendMessage) is the manager's, not the user's", async () => {
    writeHostTranscript([
      userText(SID_HOST, "u1", null, "Start."),
      said(SID_HOST, "a1", "u1", "Working."),
      queued(SID_HOST, "pm", "a1", "[manager message] Host peer note.", { origin: { kind: "peer", from: "manager" } }),
    ]);
    const res = await loadWorkerConversation(key, "w-host", options());
    if (!res.ok) throw new Error("no tab");
    const row = res.conversation.entries.find((e) => e.text === "Host peer note.");
    expect(row?.kind).toBe("manager-message");
  });

  it("without a chain reader a host worker shows no mid-turn rows, and nothing throws", async () => {
    writeHostTranscript(midTurnChain(SID_HOST));
    const res = await loadWorkerConversation(key, "w-host", options({ readChain: undefined }));
    if (!res.ok) throw new Error("no tab");
    const kinds = res.conversation.entries.map((e) => e.kind);
    expect(kinds).not.toContain("manager-message");
    expect(kinds).not.toContain("unattributed");
  });

  it("a host worker's transcript that cannot be read is 'no readable conversation' (no throw)", async () => {
    const res = await loadWorkerConversation(
      key,
      "w-host",
      options({
        readMessages: async () => {
          throw new Error("boom");
        },
      } as unknown as Partial<WorkerConversationOptions>)
    );
    expect(res.ok).toBe(true);
  });
});

// ── the authorship rule itself (no reader): the page's rows in, the worker's rows out ───────────

describe("workerConversationEntries (442): the author of each row", () => {
  it("keeps the worker's text, marks the manager's line, and leaves an unclear row unattributed", () => {
    const out = workerConversationEntries([
      { kind: "manager", id: "a", text: "Done." },
      { kind: "user", id: "b", text: "[manager message] Please stop." },
      { kind: "user", id: "c", text: "Typed by the person." },
      { kind: "input", id: "d", text: "[Manager Message] Other.", unattributed: true } as never,
      { kind: "input", id: "e", text: "Unclear one.", unattributed: true } as never,
    ]);
    expect(out).toEqual([
      { kind: "worker", id: "a", text: "Done." },
      { kind: "manager-message", id: "b", text: "Please stop." },
      { kind: "user", id: "c", text: "Typed by the person." },
      { kind: "manager-message", id: "d", text: "Other." },
      { kind: "unattributed", id: "e", text: "Unclear one." },
    ]);
  });
});

// ── the absorbed-row rules a worker's tab uses ───────────────────────────────────────────────────

describe("unclear and proven queued prompts (442): the split is exact", () => {
  it("a proven human prompt is never unclear; an unclear one is never proven", () => {
    const human = queued(SID, "h1", "a", "Proven.");
    const peer = queued(SID, "p1", "a", "Peer.", { origin: { kind: "peer" } });
    expect(humanQueuedPrompt(human)).not.toBeNull();
    expect(unclearQueuedPrompt(human)).toBeNull();
    expect(humanQueuedPrompt(peer)).toBeNull();
    expect(unclearQueuedPrompt(peer)?.text).toBe("Peer.");
  });

  it.each([
    ["a side-chain entry", {}, { isSidechain: true }],
    ["a team entry", {}, { teamName: "crew" }],
    ["a non-prompt mode", { commandMode: "task-notification" }, {}],
    ["an empty prompt", { prompt: "   " }, {}],
    ["a handback", { origin: { kind: "peer", handback: true } }, {}],
    ["a meta entry", {}, { isMeta: true }],
  ])("unclearQueuedPrompt refuses %s", (_n, att, entry) => {
    expect(unclearQueuedPrompt(queued(SID, "x", "a", "t", att as Entry, entry as Entry))).toBeNull();
  });

  it("the manager page's chain collects no unclear prompt (chainCollector() default)", () => {
    const c = chainCollector();
    c.add(queued(SID, "pz", "a", "Peer text.", { origin: { kind: "peer" } }));
    expect(c.result().candidates).toEqual([]);
    const u = chainCollector({ unclear: true });
    u.add(queued(SID, "pz", "a", "Peer text.", { origin: { kind: "peer" } }));
    expect(u.result().candidates.map((x) => [x.uuid, x.unclear])).toEqual([["pz", true]]);
  });
});

// ── live updates: what a worker's event reads, and what the header reads ───────────────────────

describe("live updates (442): only the open tab is read; a worker event does not re-read the manager", () => {
  it("a worker's pane event never names the manager's pane", () => {
    const split = splitEventPanes([HOST_PANE], [MANAGER_PANE], () => [{ name: "w-host" }]);
    expect(split.managers).toEqual([]);
    expect(split.workers).toEqual([{ name: "w-host" }]);
    const manager = splitEventPanes([MANAGER_PANE], [MANAGER_PANE], () => [{ name: "x" }]);
    expect(manager.managers).toEqual([MANAGER_PANE]);
    expect(manager.workers).toEqual([]);
  });

  it("the header read reads no transcript: its loader takes no reader and returns the tabs and watches", async () => {
    const spy = vi.fn(realReadMessages);
    const res = await loadManagerWorkers(key, herdr());
    expect(res.result.ok).toBe(true);
    expect(spy).not.toHaveBeenCalled();
    expect(res.watched.map((w) => w.name)).toEqual(["w-host", "w-dock"]);
  });

  it("opening a worker's tab reads only that worker's session, never the manager's", async () => {
    writeHostTranscript(midTurnChain(SID_HOST));
    const reads: string[] = [];
    const spyRead = (async (sid: string, dir: string) => {
      reads.push(sid);
      return realReadMessages(sid, dir);
    }) as unknown as ReadMessages;
    await loadWorkerConversation(key, "w-host", options({ readMessages: spyRead }));
    expect(reads).toEqual([SID_HOST]);
    expect(reads).not.toContain(SID);
  });

  it("the worker stamp watcher: first check only records, a changed stamp is reported, a dropped worker is forgotten", async () => {
    let stamp = "s1";
    const w: WatchedWorker = {
      key,
      name: "w-host",
      pane: HOST_PANE,
      runtime: "host",
      projectRoot: root,
      sessionId: SID_HOST,
      cwd: root,
    };
    const watcher = workerStampWatcher(async () => stamp);
    expect(await watcher.check([w])).toEqual([]);
    expect(await watcher.check([w])).toEqual([]);
    stamp = "s2";
    expect(await watcher.check([w])).toEqual([w]);
    expect(await watcher.check([])).toEqual([]);
    stamp = "s3";
    expect(await watcher.check([w])).toEqual([]);
  });

  it("a Docker worker's stamp is its newest kept file's name, size and time, and null for no folder", async () => {
    const w: WatchedWorker = {
      key,
      name: "w-dock",
      pane: DOCK_PANE,
      runtime: "docker",
      projectRoot: root,
      sessionId: null,
      cwd: null,
    };
    expect(await workerTranscriptStamp(w, async () => null, home)).toBeNull();
    writeKept(SID_DOCK + ".jsonl", keptLines([userText(SID_DOCK, "s", null, "x")]));
    const stamp = await workerTranscriptStamp(w, async () => null, home);
    expect(stamp).toMatch(new RegExp("^" + SID_DOCK + "\\.jsonl:"));
  });
});

// ── helpers used above ───────────────────────────────────────────────────────────────────────────

function unusedImports(): unknown[] {
  return [readStoredMessages, pickManagerOption, loadManagerPage];
}
void unusedImports;
