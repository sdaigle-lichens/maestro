// `454`: sessions:reply's core (session-reply.ts, checked-send.ts): a worker's tab and an other session's page. The
// herdr port is herdrOver over a fake exec that answers the real argv (pane list, agent read, process-info, agent
// prompt, pane run) and records every send, so "nothing was typed" is asserted on the argv herdr would get. The pane
// list is read fresh at each lookup and can change between two reads. Real epic state in a temp checkout. Unit only.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { addWorker, createEpic, finishWorker, setManager } from "../../src/core/epics.js";
import { herdrOver, type HerdrExec } from "../../src/core/herdr-client.js";
import { managerKey } from "../../src/core/managers.js";
import type { OtherSession } from "../../src/core/contracts.js";
import { replyToSession } from "../../src/core/session-reply.js";
import { otherReplyPane } from "../../src/core/live-sessions.js";
import { screenMenuCheck } from "../../src/core/manager-menu.js";
import { workerTranscriptDir } from "../../src/core/worker-runtime.js";
import { IDLE_WITH_A_NUMBERED_QUESTION, QUESTION_ABOVE_PERMISSION_MENU } from "./manager-screens-436.js";

const SID = "5a1f0c2e-7b3d-4e8a-9c61-0d2e4f6a8b10"; // the manager
const SID_HOST = "6b2a1d3f-8c4e-4f9b-8d72-1e3f5a7b9c21"; // the host worker
const SID_DOCK = "7c3b2e4a-9d5f-4a0c-9e83-2f4a6b8c9d32"; // the Docker worker's kept session (no pane session)
const SID_OTHER = "8d4c3f5b-0e6a-4b1d-8f94-3a5b7c9d0e43"; // an other session
const MANAGER_PANE = "w1:p1";
const HOST_PANE = "w1:p2";
const DOCK_PANE = "w1:p3";
const OTHER_PANE = "w1:p4";
const CMDLINE_SECRET = "--secret-token-454";
const CLEAN_SCREEN = IDLE_WITH_A_NUMBERED_QUESTION;
const MENU_SCREEN = QUESTION_ABOVE_PERMISSION_MENU;

let tmp = "";
let saved: string | undefined;
let root = "";
let home = "";
let key = "";

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-454-reply-"));
  saved = process.env.CLAUDE_CONFIG_DIR;
  process.env.CLAUDE_CONFIG_DIR = path.join(tmp, "cfg");
  home = path.join(tmp, "home");
  fs.mkdirSync(home, { recursive: true });
  root = path.join(tmp, "alpha");
  fs.mkdirSync(path.join(root, ".git"), { recursive: true });
  root = fs.realpathSync(root);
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

type Row = { paneId: string; cwd: string; status: string | null; sid: string | null };
interface St {
  rows: Row[];
  /** Run after each pane list is answered (the list answered before it is the one the caller read). */
  onList?: (n: number) => void;
  screen: string | null;
  /** process-info answers, one per call; the last one repeats. */
  procs: string[];
  sendOk: boolean;
  lists: number;
  calls: string[][];
}

function paneRow(r: Row) {
  return {
    pane_id: r.paneId,
    cwd: r.cwd,
    agent_status: r.status,
    terminal_title_stripped: "t",
    agent_session: r.sid === null ? null : { value: r.sid },
  };
}
function procAnswer(program: string, argv: string[]) {
  return JSON.stringify({
    result: {
      process_info: {
        foreground_processes: [{ name: program, argv0: argv[0], argv, cmdline: argv.join(" ") + " " + CMDLINE_SECRET }],
      },
    },
  });
}
const DOCK_ARGV = ["docker", "run", "-it", "--rm", "--name", "maestro-worker-w-dock", "img", "claude"];

function world(over: Partial<St> = {}): { st: St; port: ReturnType<typeof herdrOver> } {
  const st: St = {
    rows: [
      { paneId: MANAGER_PANE, cwd: root, status: "idle", sid: SID },
      { paneId: HOST_PANE, cwd: root, status: "idle", sid: SID_HOST },
      { paneId: DOCK_PANE, cwd: root, status: "idle", sid: null },
      { paneId: OTHER_PANE, cwd: root, status: "working", sid: SID_OTHER },
    ],
    screen: CLEAN_SCREEN,
    procs: [procAnswer("docker", DOCK_ARGV)],
    sendOk: true,
    lists: 0,
    calls: [],
    ...over,
  };
  const exec: HerdrExec = async (args) => {
    st.calls.push(args);
    const [a, b] = args;
    if (a === "pane" && b === "list") {
      st.lists += 1;
      const snap = JSON.stringify(st.rows.map(paneRow));
      st.onList?.(st.lists);
      return { ok: true, stdout: snap, stderr: "" };
    }
    if (a === "agent" && b === "read")
      return st.screen === null
        ? { ok: false, stdout: "", stderr: "gone" }
        : { ok: true, stdout: st.screen, stderr: "" };
    if (a === "pane" && b === "process-info") {
      const p = st.procs.length > 1 ? (st.procs.shift() as string) : (st.procs[0] as string);
      return { ok: true, stdout: p, stderr: "" };
    }
    if ((a === "agent" && b === "prompt") || (a === "pane" && b === "run"))
      return st.sendOk ? { ok: true, stdout: "", stderr: "" } : { ok: false, stdout: "", stderr: "herdr refused" };
    return { ok: false, stdout: "", stderr: "unexpected " + args.join(" ") };
  };
  return { st, port: herdrOver(exec) };
}

function sends(st: St): string[][] {
  return st.calls.filter((c) => (c[0] === "agent" && c[1] === "prompt") || (c[0] === "pane" && c[1] === "run"));
}
const workerRef = (worker: string) => ({ kind: "worker", key, worker });
function opts(port: ReturnType<typeof herdrOver>, sessions: OtherSession[] = []) {
  return { herdr: port, otherSessions: async () => sessions, home };
}
function session(over: Partial<OtherSession> = {}): OtherSession {
  return {
    id: "sess-other",
    sessionId: SID_OTHER,
    name: "other",
    projectRoot: root,
    projectName: "alpha",
    worktree: null,
    paneId: OTHER_PANE,
    state: "working",
    color: "#112233",
    ...over,
  };
}

describe("precondition (454): the clean screen the tests use reads as no menu", () => {
  it("screenMenuCheck says no-menu for CLEAN_SCREEN", () => {
    expect(screenMenuCheck(CLEAN_SCREEN)).toBe("no-menu");
  });
});

describe("host worker (454): herdr agent prompt, the checked send", () => {
  it("types the text verbatim with agent prompt and reports sentText, after two uncached lookups", async () => {
    const { st, port } = world();
    const text = "  keep going\nplease  ";
    const res = await replyToSession(workerRef("w-host"), text, opts(port));
    expect(res).toMatchObject({ ok: true, state: "waiting", sentText: text });
    expect(sends(st)).toEqual([["agent", "prompt", HOST_PANE, text]]);
    expect(st.lists).toBe(2);
  });

  it("refuses a blocked worker, a missing status and an unknown status: nothing typed", async () => {
    for (const status of ["blocked", null, "weird"]) {
      const { st, port } = world();
      st.rows[1] = { paneId: HOST_PANE, cwd: root, status, sid: SID_HOST };
      const res = await replyToSession(workerRef("w-host"), "hi", opts(port));
      expect(res.ok).toBe(false);
      expect(sends(st)).toEqual([]);
    }
  });

  it("refuses a menu on the worker's screen and an unreadable screen: nothing typed", async () => {
    const menu = world({ screen: MENU_SCREEN });
    expect(await replyToSession(workerRef("w-host"), "hi", opts(menu.port))).toMatchObject({
      ok: false,
      reason: "menu",
    });
    expect(sends(menu.st)).toEqual([]);
    const unread = world({ screen: null });
    expect(await replyToSession(workerRef("w-host"), "hi", opts(unread.port))).toMatchObject({
      ok: false,
      reason: "menu",
    });
    expect(sends(unread.st)).toEqual([]);
  });

  it("refuses when the pane's session changes between the two lookups: nothing typed", async () => {
    const { st, port } = world();
    st.onList = (n) => {
      if (n === 1) st.rows[1] = { paneId: HOST_PANE, cwd: root, status: "idle", sid: SID_OTHER };
    };
    const res = await replyToSession(workerRef("w-host"), "hi", opts(port));
    expect(res).toMatchObject({ ok: false, reason: "changed" });
    expect(sends(st)).toEqual([]);
  });

  it("refuses when the pane id changes between the two lookups: nothing typed", async () => {
    const { st, port } = world();
    st.onList = (n) => {
      if (n === 1) st.rows[1] = { paneId: "w1:p9", cwd: root, status: "idle", sid: SID_HOST };
    };
    expect(await replyToSession(workerRef("w-host"), "hi", opts(port))).toMatchObject({
      ok: false,
      reason: "not-live",
    });
    expect(sends(st)).toEqual([]);
  });

  it("refuses a worker whose pane has no session or is gone: nothing typed", async () => {
    const noSession = world();
    noSession.st.rows[1] = { paneId: HOST_PANE, cwd: root, status: "idle", sid: null };
    expect(await replyToSession(workerRef("w-host"), "hi", opts(noSession.port))).toMatchObject({ ok: false });
    expect(sends(noSession.st)).toEqual([]);
    const gone = world();
    gone.st.rows.splice(1, 1);
    expect(await replyToSession(workerRef("w-host"), "hi", opts(gone.port))).toMatchObject({
      ok: false,
      reason: "not-live",
    });
    expect(sends(gone.st)).toEqual([]);
  });

  it("refuses a finished worker and an unknown worker: nothing typed", async () => {
    finishWorker(root, "billing", "w-host", home);
    const { st, port } = world();
    expect(await replyToSession(workerRef("w-host"), "hi", opts(port))).toMatchObject({
      ok: false,
      reason: "finished",
    });
    expect(await replyToSession(workerRef("w-ghost"), "hi", opts(port))).toMatchObject({
      ok: false,
      reason: "unknown",
    });
    expect(sends(st)).toEqual([]);
  });

  it("refuses the manager marker in any case and after leading spaces, and an empty text: nothing typed", async () => {
    const { st, port } = world();
    for (const text of ["[manager message] x", "   [MANAGER MESSAGE] x", "\t[Manager Message]"]) {
      expect(await replyToSession(workerRef("w-host"), text, opts(port))).toMatchObject({
        ok: false,
        reason: "manager-message",
      });
    }
    expect(await replyToSession(workerRef("w-host"), "  \n ", opts(port))).toMatchObject({
      ok: false,
      reason: "empty",
    });
    expect(sends(st)).toEqual([]);
  });

  it("reports a herdr refusal of the send as failed, with no sentText", async () => {
    const { st, port } = world({ sendOk: false });
    const res = await replyToSession(workerRef("w-host"), "hi", opts(port));
    expect(res).toMatchObject({ ok: false, reason: "failed" });
    expect(res).not.toHaveProperty("sentText");
    expect(sends(st)).toHaveLength(1);
  });
});

describe("Docker worker (454): herdr pane run after both container checks", () => {
  it("folds a several-line text to one line, types it with pane run, and checks the container at both lookups", async () => {
    const { st, port } = world();
    const res = await replyToSession(workerRef("w-dock"), "line one\n  line two\r\nthree", opts(port));
    expect(res).toMatchObject({ ok: true, sentText: "line one line two three" });
    expect(sends(st)).toEqual([["pane", "run", DOCK_PANE, "line one line two three"]]);
    expect(st.calls.filter((c) => c[0] === "pane" && c[1] === "process-info")).toHaveLength(2);
  });

  it("types a dash-led text as one argv word with no -- (pane run)", async () => {
    const { st, port } = world();
    await replyToSession(workerRef("w-dock"), "-x --help", opts(port));
    expect(sends(st)).toEqual([["pane", "run", DOCK_PANE, "-x --help"]]);
    expect(sends(st)[0]).not.toContain("--");
  });

  it("refuses another container, a plain shell and an unreadable answer: nothing typed, no process text in the result", async () => {
    const cases: Array<[string, string]> = [
      ["another container", procAnswer("docker", ["docker", "run", "--name", "maestro-worker-w-other", "img"])],
      ["a plain shell", procAnswer("zsh", ["zsh"])],
      ["an unreadable answer", "not json " + CMDLINE_SECRET],
    ];
    for (const [, answer] of cases) {
      const { st, port } = world({ procs: [answer] });
      const res = await replyToSession(workerRef("w-dock"), "hi", opts(port));
      expect(res).toMatchObject({ ok: false, reason: "not-live" });
      expect(JSON.stringify(res)).not.toContain(CMDLINE_SECRET);
      expect(JSON.stringify(res)).not.toContain("docker run");
      expect(sends(st)).toEqual([]);
    }
  });

  it("refuses a container that changes between the two checks: nothing typed", async () => {
    const { st, port } = world({
      procs: [
        procAnswer("docker", DOCK_ARGV),
        procAnswer("docker", ["docker", "run", "--name", "maestro-worker-w-other", "img"]),
      ],
    });
    const res = await replyToSession(workerRef("w-dock"), "hi", opts(port));
    expect(res).toMatchObject({ ok: false, reason: "not-live" });
    expect(sends(st)).toEqual([]);
  });

  it("refuses a Docker worker's pane that carries a Claude session id: nothing typed", async () => {
    const { st, port } = world();
    st.rows[2] = { paneId: DOCK_PANE, cwd: root, status: "idle", sid: SID_DOCK };
    expect(await replyToSession(workerRef("w-dock"), "hi", opts(port))).toMatchObject({
      ok: false,
      reason: "not-live",
    });
    expect(sends(st)).toEqual([]);
  });

  it("refuses a Docker worker with an unknown status before any container check decides: nothing typed", async () => {
    const { st, port } = world();
    st.rows[2] = { paneId: DOCK_PANE, cwd: root, status: null, sid: null };
    expect(await replyToSession(workerRef("w-dock"), "hi", opts(port))).toMatchObject({
      ok: false,
      reason: "status-unknown",
    });
    expect(sends(st)).toEqual([]);
  });

  it("refuses a Docker worker when its marker text is typed: nothing typed", async () => {
    const { st, port } = world();
    expect(await replyToSession(workerRef("w-dock"), "[manager message] x", opts(port))).toMatchObject({
      ok: false,
      reason: "manager-message",
    });
    expect(sends(st)).toEqual([]);
  });
});

describe("other session (454): herdr agent prompt, its listed pane", () => {
  it("types the text verbatim to the session's pane, found from a fresh list, and ignores any pane id the caller sends", async () => {
    const { st, port } = world();
    const res = await replyToSession(
      { kind: "other", id: "sess-other", paneId: HOST_PANE },
      "hello there",
      opts(port, [session()])
    );
    expect(res).toMatchObject({ ok: true, state: "working", sentText: "hello there" });
    expect(sends(st)).toEqual([["agent", "prompt", OTHER_PANE, "hello there"]]);
    expect(st.lists).toBe(2);
  });

  it("refuses a session with no pane, and a session whose pane carries another session: nothing typed", async () => {
    const { st, port } = world();
    expect(
      await replyToSession({ kind: "other", id: "sess-other" }, "hi", opts(port, [session({ paneId: null })]))
    ).toMatchObject({
      ok: false,
      reason: "not-live",
    });
    st.rows[3] = { paneId: OTHER_PANE, cwd: root, status: "idle", sid: "9999" };
    expect(await replyToSession({ kind: "other", id: "sess-other" }, "hi", opts(port, [session()]))).toMatchObject({
      ok: false,
      reason: "not-live",
    });
    expect(sends(st)).toEqual([]);
  });

  it("refuses a session that is not live any more: nothing typed", async () => {
    const { st, port } = world();
    expect(await replyToSession({ kind: "other", id: "gone" }, "hi", opts(port, [session()]))).toMatchObject({
      ok: false,
      reason: "unknown",
    });
    expect(sends(st)).toEqual([]);
  });

  it("refuses a session that changes its pane between the two lookups: nothing typed", async () => {
    const { st, port } = world();
    st.onList = (n) => {
      if (n === 1) st.rows[3] = { paneId: "w1:p8", cwd: root, status: "idle", sid: SID_OTHER };
    };
    expect(await replyToSession({ kind: "other", id: "sess-other" }, "hi", opts(port, [session()]))).toMatchObject({
      ok: false,
      reason: "not-live",
    });
    expect(sends(st)).toEqual([]);
  });

  it("refuses a missing or blocked status, a menu, and the manager marker: nothing typed", async () => {
    const { st, port } = world();
    st.rows[3] = { paneId: OTHER_PANE, cwd: root, status: null, sid: SID_OTHER };
    expect(await replyToSession({ kind: "other", id: "sess-other" }, "hi", opts(port, [session()]))).toMatchObject({
      ok: false,
      reason: "status-unknown",
    });
    st.rows[3] = { paneId: OTHER_PANE, cwd: root, status: "blocked", sid: SID_OTHER };
    expect(await replyToSession({ kind: "other", id: "sess-other" }, "hi", opts(port, [session()]))).toMatchObject({
      ok: false,
      reason: "blocked",
    });
    st.rows[3] = { paneId: OTHER_PANE, cwd: root, status: "idle", sid: SID_OTHER };
    st.screen = MENU_SCREEN;
    expect(await replyToSession({ kind: "other", id: "sess-other" }, "hi", opts(port, [session()]))).toMatchObject({
      ok: false,
      reason: "menu",
    });
    st.screen = CLEAN_SCREEN;
    expect(
      await replyToSession({ kind: "other", id: "sess-other" }, "[manager message] x", opts(port, [session()]))
    ).toMatchObject({
      ok: false,
      reason: "manager-message",
    });
    expect(sends(st)).toEqual([]);
  });

  it("a Docker worker's session whose manager is closed stays read only with the true reason", async () => {
    const dir = workerTranscriptDir(home, root, "w-dock");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, SID_DOCK + ".jsonl"), '{"type":"user"}\n');
    const { st, port } = world();
    const dock = session({ id: "sess-dock", sessionId: SID_DOCK, paneId: null, state: "live" });
    const res = await replyToSession({ kind: "other", id: "sess-dock" }, "hi", opts(port, [dock]));
    expect(res).toMatchObject({ ok: false, reason: "not-live" });
    expect(JSON.stringify(res)).toContain("can't be matched");
    expect(JSON.stringify(res)).not.toContain("no herdr pane");
    expect(sends(st)).toEqual([]);
  });

  it("otherReplyPane: no panes list is herdr unavailable; a list without the pane is no herdr pane", () => {
    expect(otherReplyPane(session({ paneId: null }), null, () => false)).toEqual({
      ok: false,
      why: "herdr is not available",
    });
    expect(otherReplyPane(session({ paneId: null }), [], () => false)).toEqual({
      ok: false,
      why: "it has no herdr pane",
    });
  });
});
