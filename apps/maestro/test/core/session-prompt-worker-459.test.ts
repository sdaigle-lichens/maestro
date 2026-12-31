// 459: `sessions:answer` on a worker's tab (host and Docker) through herdrOver over a fake exec that answers the real argv
// and records every send. Real epic state in a temp checkout; a Docker worker's kept transcript is a real file.
// Each refusal asserts that no key was sent. Unit only.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { addWorker, createEpic, setManager } from "../../src/core/epics.js";
import { herdrOver, type HerdrExec } from "../../src/core/herdr-client.js";
import { managerKey, type ManagerMessage } from "../../src/core/managers.js";
import { answerSessionPrompt, type SessionPromptOptions } from "../../src/core/session-prompt.js";
import { workerTranscriptDir } from "../../src/core/worker-runtime.js";
import { PROMPT_BASH, PROMPT_EDIT } from "./manager-permission-screens-450.js";

const SID = "5a1f0c2e-7b3d-4e8a-9c61-0d2e4f6a8b10";
const SID_HOST = "6b2a1d3f-8c4e-4f9b-8d72-1e3f5a7b9c21";
const SID_DOCK_KEPT = "7c3b2e4a-9d5f-4a0c-9e83-2f4a6b8c9d32";
const MANAGER_PANE = "w1:p1";
const HOST_PANE = "w1:p2";
const DOCK_PANE = "w1:p3";
const CURL = "curl -sI https://example.com";
const DOCK_ARGV = ["docker", "run", "-it", "--rm", "--name", "maestro-worker-w-dock", "img", "claude"];
const WRONG_ARGV = ["docker", "run", "-it", "--rm", "--name", "maestro-worker-someone-else", "img", "claude"];

let tmp = "";
let saved: string | undefined;
let root = "";
let home = "";
let key = "";

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-459-worker-"));
  saved = process.env.CLAUDE_CONFIG_DIR;
  process.env.CLAUDE_CONFIG_DIR = path.join(tmp, "cfg");
  home = path.join(tmp, "home");
  fs.mkdirSync(home, { recursive: true });
  root = fs.realpathSync(fs.mkdirSync(path.join(tmp, "alpha"), { recursive: true }) ?? path.join(tmp, "alpha"));
  fs.mkdirSync(path.join(root, ".git"), { recursive: true });
  createEpic(root, "billing", { goal: "g" });
  setManager(root, "billing", "bill-mgr", SID);
  key = managerKey(root, "billing");
  addWorker(root, "billing", "w-host", "10-x.md", HOST_PANE, { runtime: "host", manager_approval: false });
  addWorker(root, "billing", "w-dock", "11-y.md", DOCK_PANE, { runtime: "docker", manager_approval: false });
  // A Docker worker's kept transcript: one file named by its session id (the messages come from readEntries).
  const dir = workerTranscriptDir(home, root, "w-dock");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(
    path.join(dir, SID_DOCK_KEPT + ".jsonl"),
    JSON.stringify({ type: "assistant", uuid: "k1", message: { content: [] } }) + "\n"
  );
});
afterEach(() => {
  if (saved === undefined) delete process.env.CLAUDE_CONFIG_DIR;
  else process.env.CLAUDE_CONFIG_DIR = saved;
  fs.rmSync(tmp, { recursive: true, force: true });
});

interface Row {
  paneId: string;
  cwd: string;
  status: string | null;
  sid: string | null;
}
interface St {
  rows: Row[];
  screen: string | null;
  procs: string[];
  calls: string[][];
  hostMsgs: ManagerMessage[];
  keptMsgs: ManagerMessage[];
}

const call = (name: string, input: Record<string, unknown> = {}, id = "t-" + name + Math.random()): ManagerMessage => ({
  type: "assistant",
  uuid: "a-" + id,
  message: { content: [{ type: "tool_use", id, name, input }] },
});
const bash = (command: string) => call("Bash", { command });

const paneRow = (r: Row) => ({
  pane_id: r.paneId,
  cwd: r.cwd,
  agent_status: r.status,
  terminal_title_stripped: "t",
  agent_session: r.sid === null ? null : { value: r.sid },
});
const procAnswer = (argv: string[]) =>
  JSON.stringify({
    result: {
      process_info: { foreground_processes: [{ name: "docker", argv0: argv[0], argv, cmdline: argv.join(" ") }] },
    },
  });

function world(over: Partial<St> = {}, sessionOpts: Partial<SessionPromptOptions> = {}) {
  const st: St = {
    rows: [
      { paneId: MANAGER_PANE, cwd: root, status: "idle", sid: SID },
      { paneId: HOST_PANE, cwd: root, status: "blocked", sid: SID_HOST },
      { paneId: DOCK_PANE, cwd: root, status: "blocked", sid: null },
    ],
    screen: PROMPT_BASH,
    procs: [procAnswer(DOCK_ARGV)],
    calls: [],
    hostMsgs: [bash(CURL)],
    keptMsgs: [bash(CURL)],
    ...over,
  };
  const exec: HerdrExec = async (args) => {
    st.calls.push(args);
    const [a, b] = args;
    if (a === "pane" && b === "list") return { ok: true, stdout: JSON.stringify(st.rows.map(paneRow)), stderr: "" };
    if (a === "agent" && b === "read")
      return st.screen === null
        ? { ok: false, stdout: "", stderr: "gone" }
        : { ok: true, stdout: st.screen, stderr: "" };
    if (a === "pane" && b === "process-info") {
      const p = st.procs.length > 1 ? (st.procs.shift() as string) : (st.procs[0] as string);
      return { ok: true, stdout: p, stderr: "" };
    }
    if ((a === "agent" && b === "send-keys") || (a === "pane" && b === "send-keys"))
      return { ok: true, stdout: "", stderr: "" };
    return { ok: false, stdout: "", stderr: "unexpected " + args.join(" ") };
  };
  const port = herdrOver(exec);
  const opts: SessionPromptOptions = {
    herdr: port,
    otherSessions: async () => [],
    readMessages: async () => st.hostMsgs,
    readEntries: async () => st.keptMsgs,
    home,
    ...sessionOpts,
  };
  const answer = (ref: unknown, button: unknown, seen: unknown) => answerSessionPrompt(ref, button, seen, opts);
  return { st, answer, presses: () => st.calls.filter((c) => c[1] === "send-keys") };
}

const host = () => ({ kind: "worker", key, worker: "w-host" });
const dock = () => ({ kind: "worker", key, worker: "w-dock" });

describe("459 worker tab, host worker", () => {
  it("Allow once presses the plain Yes digit through herdr agent send-keys", async () => {
    const w = world();
    expect(await w.answer(host(), "allow", PROMPT_BASH)).toEqual({ ok: true, button: "allow" });
    expect(w.presses()).toEqual([["agent", "send-keys", HOST_PANE, "1"]]);
  });
  it("Deny presses esc", async () => {
    const w = world();
    expect(await w.answer(host(), "deny", PROMPT_BASH)).toEqual({ ok: true, button: "deny" });
    expect(w.presses()).toEqual([["agent", "send-keys", HOST_PANE, "esc"]]);
  });
  it("approve and reject are refused on a worker's tab, nothing pressed", async () => {
    for (const b of ["approve", "reject"]) {
      const w = world();
      expect(await w.answer(host(), b, PROMPT_BASH)).toMatchObject({ ok: false, reason: "wrong-button" });
      expect(w.presses()).toEqual([]);
    }
  });
  it("the next prompt replaces the first before the press: nothing pressed", async () => {
    const w = world({ screen: PROMPT_EDIT, hostMsgs: [call("Edit")] });
    expect((await w.answer(host(), "allow", PROMPT_BASH)).ok).toBe(false);
    expect(w.presses()).toEqual([]);
  });
  it("new lines above the block: still pressed", async () => {
    const w = world({ screen: "⏺ step 4 of 9\n\n" + PROMPT_BASH });
    expect((await w.answer(host(), "allow", PROMPT_BASH)).ok).toBe(true);
    expect(w.presses()).toEqual([["agent", "send-keys", HOST_PANE, "1"]]);
  });
  it("several calls with a Write beside the Bash call: refused, nothing pressed", async () => {
    const w = world({ hostMsgs: [bash(CURL), call("Write", { file_path: "/x" })] });
    expect((await w.answer(host(), "allow", PROMPT_BASH)).ok).toBe(false);
    expect(w.presses()).toEqual([]);
  });
  it("the pane's session changed between the two lookups: changed, nothing pressed", async () => {
    const w = world();
    let first = true;
    const port = herdrOver(async (args) => {
      if (args[0] === "pane" && args[1] === "list") {
        const rows = first
          ? w.st.rows
          : w.st.rows.map((r) => (r.paneId === HOST_PANE ? { ...r, sid: "other-session" } : r));
        first = false;
        return { ok: true, stdout: JSON.stringify(rows.map(paneRow)), stderr: "" };
      }
      return { ok: true, stdout: w.st.screen ?? "", stderr: "" };
    });
    const r = await answerSessionPrompt(host(), "allow", PROMPT_BASH, {
      herdr: port,
      otherSessions: async () => [],
      readMessages: async () => [bash(CURL)],
      readEntries: async () => [],
      home,
    });
    expect(r).toMatchObject({ ok: false });
    expect(w.presses()).toEqual([]);
  });
});

describe("459 worker tab, Docker worker", () => {
  it("DOCKER_PANE_KEYS_CHECKED (default true): Allow once presses 1 through herdr pane send-keys", async () => {
    const w = world({ keptMsgs: [bash(CURL)] });
    expect(await w.answer(dock(), "allow", PROMPT_BASH)).toEqual({ ok: true, button: "allow" });
    expect(w.presses()).toEqual([["pane", "send-keys", DOCK_PANE, "1"]]);
  });
  it("DOCKER_PANE_KEYS_CHECKED true (default): Deny presses esc through pane send-keys", async () => {
    const w = world({ keptMsgs: [bash(CURL)] });
    expect(await w.answer(dock(), "deny", PROMPT_BASH)).toEqual({ ok: true, button: "deny" });
    expect(w.presses()).toEqual([["pane", "send-keys", DOCK_PANE, "esc"]]);
  });
  it("dockerKeys false: refused docker-unchecked, nothing pressed", async () => {
    const w = world({ keptMsgs: [bash(CURL)] }, { dockerKeys: false });
    expect(await w.answer(dock(), "allow", PROMPT_BASH)).toMatchObject({ ok: false, reason: "docker-unchecked" });
    expect(w.st.calls.filter((c) => c[1] === "send-keys")).toEqual([]);
  });
  it("container not in front on the first lookup: refused, nothing pressed", async () => {
    const w = world({ procs: [procAnswer(WRONG_ARGV)], keptMsgs: [bash(CURL)] });
    expect((await w.answer(dock(), "allow", PROMPT_BASH)).ok).toBe(false);
    expect(w.presses()).toEqual([]);
  });
  it("container in front on the first lookup, another one on the second: refused, nothing pressed", async () => {
    const w = world({ procs: [procAnswer(DOCK_ARGV), procAnswer(WRONG_ARGV)], keptMsgs: [bash(CURL)] });
    expect((await w.answer(dock(), "allow", PROMPT_BASH)).ok).toBe(false);
    expect(w.presses()).toEqual([]);
  });
  it("process information unreadable: refused, nothing pressed", async () => {
    const w = world({ procs: ["not json"], keptMsgs: [bash(CURL)] });
    expect((await w.answer(dock(), "allow", PROMPT_BASH)).ok).toBe(false);
    expect(w.presses()).toEqual([]);
  });
  it("the Docker pane carries a Claude session: refused, nothing pressed", async () => {
    const w = world({
      rows: [
        { paneId: MANAGER_PANE, cwd: root, status: "idle", sid: SID },
        { paneId: DOCK_PANE, cwd: root, status: "blocked", sid: SID_HOST },
      ],
      keptMsgs: [bash(CURL)],
    });
    expect((await w.answer(dock(), "allow", PROMPT_BASH)).ok).toBe(false);
    expect(w.presses()).toEqual([]);
  });
  it("no kept messages for the prompt: unrecognised, nothing pressed", async () => {
    const w = world({ keptMsgs: [] });
    expect((await w.answer(dock(), "allow", PROMPT_BASH)).ok).toBe(false);
    expect(w.presses()).toEqual([]);
  });
});

describe("459 other session that is a Docker worker (no pane carries its session)", () => {
  it("no card: the answer is refused and nothing is pressed", async () => {
    const w = world(
      {},
      {
        otherSessions: async () => [
          {
            id: "o-1",
            sessionId: SID_DOCK_KEPT,
            name: "s",
            projectRoot: root,
            projectName: "alpha",
            worktree: null,
            paneId: null,
            state: "live",
            color: "#336699",
          },
        ],
      }
    );
    expect((await w.answer({ kind: "other", id: "o-1" }, "allow", PROMPT_BASH)).ok).toBe(false);
    expect(w.presses()).toEqual([]);
  });
});

describe("459 no channel takes a pane id", () => {
  it("a pane id as the ref is unknown; nothing pressed", async () => {
    const w = world();
    expect(await w.answer(HOST_PANE, "allow", PROMPT_BASH)).toMatchObject({ ok: false, reason: "unknown" });
    expect(await w.answer({ kind: "pane", paneId: HOST_PANE }, "allow", PROMPT_BASH)).toMatchObject({
      ok: false,
      reason: "unknown",
    });
    expect(w.presses()).toEqual([]);
  });
  it("a pane id given as the worker name is unknown; nothing pressed", async () => {
    const w = world();
    expect((await w.answer({ kind: "worker", key, worker: HOST_PANE }, "allow", PROMPT_BASH)).ok).toBe(false);
    expect(w.presses()).toEqual([]);
  });
  it("a pane id beside a valid ref is ignored: the press goes to the worker's own pane only", async () => {
    const w = world();
    expect((await w.answer({ ...host(), paneId: DOCK_PANE }, "allow", PROMPT_BASH)).ok).toBe(true);
    expect(w.presses()).toEqual([["agent", "send-keys", HOST_PANE, "1"]]);
  });
});
