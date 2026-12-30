// live-sessions.ts (`443`): the other live sessions the sidebar lists, and the log folder a chat view's Log tab reads.
// Real fs in temp projects, herdr unavailable (panes null): liveness comes from heartbeats alone. No path from the renderer.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { rederiveSessionName } from "../../src/core/session-name.js";
import {
  checkSessionLogRef,
  listOtherSessions,
  loadOtherConversation,
  locateSessionLog,
  sessionLogLocation,
} from "../../src/core/live-sessions.js";
import { endSessionState, reopenSessionState } from "../../src/core/session-end.js";
import { isSessionEnded, SESSION_HEARTBEAT_NAME } from "../../src/core/session-paths.js";
import { addWorker, createEpic, setManager } from "../../src/core/epics.js";
import { managerKey } from "../../src/core/managers.js";
import { worktreePathFor } from "../../src/core/worktree.js";
import { workerTranscriptDir } from "../../src/core/worker-runtime.js";
import type { HerdrPane } from "../../src/core/herdr-client.js";

const NOW = Date.parse("2026-12-30T12:00:00Z");
const LIVE = "11111111-aaaa-4bbb-8ccc-0000000000b1";
const STALE = "11111111-aaaa-4bbb-8ccc-0000000000b2";
const ENDED = "11111111-aaaa-4bbb-8ccc-0000000000b3";
const MGR = "21111111-aaaa-4bbb-8ccc-0000000000c1";
const HOSTW = "21111111-aaaa-4bbb-8ccc-0000000000c2";
const DOCKW = "21111111-aaaa-4bbb-8ccc-0000000000c3";
const FREE = "21111111-aaaa-4bbb-8ccc-0000000000c4";
const HOST_PANE_443 = "w2:p1";
const DOCK_PANE_443 = "w2:p2";
const MGR_PANE_443 = "w2:m";

let tmp: string;
let proj: string;
let claudeDir: string;

function session(id: string, heartbeatAgeMs: number | null): void {
  const dir = path.join(claudeDir, "maestro_sessions", id);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "log.jsonl"), "{}\n");
  if (heartbeatAgeMs !== null) {
    const hb = path.join(dir, SESSION_HEARTBEAT_NAME);
    fs.writeFileSync(hb, "");
    const when = new Date(NOW - heartbeatAgeMs);
    fs.utimesSync(hb, when, when);
  }
}

function session2(root: string, id: string): void {
  const dir = path.join(root, ".claude", "maestro_sessions", id);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "log.jsonl"), "{}\n");
  const hb = path.join(dir, SESSION_HEARTBEAT_NAME);
  fs.writeFileSync(hb, "");
  fs.utimesSync(hb, new Date(NOW - 1000), new Date(NOW - 1000));
}

const list = () =>
  listOtherSessions({ roots: [proj], panes: null, avatars: [], worktreesOf: () => [], home: tmp, now: NOW });

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-443-live-"));
  proj = path.join(tmp, "proj");
  claudeDir = path.join(proj, ".claude");
  fs.mkdirSync(claudeDir, { recursive: true });
});

afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe("listOtherSessions without herdr (443)", () => {
  it("lists a session with a fresh heartbeat once, and leaves out a stale one", () => {
    session(LIVE, 1000);
    session(STALE, 60 * 60 * 1000);
    const out = list();
    expect(out.map((s) => s.id)).toEqual([LIVE]);
    expect(out[0]).toMatchObject({ sessionId: LIVE, projectRoot: proj, worktree: null, paneId: null, state: "live" });
  });

  it("leaves out an ended session, and lists it again once its start removes the mark", () => {
    session(ENDED, 1000);
    endSessionState(claudeDir, ENDED, "clear", new Date(NOW));
    expect(list().map((s) => s.id)).toEqual([]);
    reopenSessionState(claudeDir, ENDED);
    fs.utimesSync(
      path.join(claudeDir, "maestro_sessions", ENDED, SESSION_HEARTBEAT_NAME),
      new Date(NOW),
      new Date(NOW)
    );
    expect(list().map((s) => s.id)).toEqual([ENDED]);
  });

  it("returns nothing when no checkout is given", () => {
    session(LIVE, 1000);
    expect(listOtherSessions({ roots: [], panes: null, avatars: [], worktreesOf: () => [], now: NOW })).toEqual([]);
  });
});

describe("session log refs (443)", () => {
  it("refuses a manager key that is not in the recorded state", () => {
    const r = checkSessionLogRef({ kind: "manager", key: "not-a-manager" }, null);
    expect(r).toMatchObject({ ok: false, reason: "unknown" });
    expect(locateSessionLog({ kind: "manager", key: "not-a-manager" }, { panes: null, home: tmp })).toBeNull();
  });

  it("refuses a worker name that is not recorded under a manager", () => {
    const r = checkSessionLogRef({ kind: "worker", key: "not-a-manager", worker: "ghost" }, null);
    expect(r.ok).toBe(false);
    expect(
      locateSessionLog({ kind: "worker", key: "not-a-manager", worker: "ghost" }, { panes: null, home: tmp })
    ).toBeNull();
  });

  it("resolves only a well-formed session id to a folder, never a path", () => {
    session(LIVE, 1000);
    expect(sessionLogLocation([proj], LIVE)?.dir).toBe(path.join(claudeDir, "maestro_sessions", LIVE));
    expect(sessionLogLocation([proj], "../../etc")).toBeNull();
    expect(sessionLogLocation([proj], "/etc/passwd")).toBeNull();
    expect(sessionLogLocation([proj], "x".repeat(3))).toBeNull();
  });

  it("refuses an other-session conversation for an id not in the freshly computed list", async () => {
    session(LIVE, 1000);
    const r = await loadOtherConversation("not-in-list", list(), null, async () => []);
    expect(r).toMatchObject({ ok: false, reason: "unknown" });
  });
});

// ── 443: a Docker worker's and a linked worktree's log, through locateSessionLog (real recorded state) ──

const MGR_SID = "22222222-aaaa-4bbb-8ccc-0000000000m1";
const DOCK_SID = "22222222-aaaa-4bbb-8ccc-0000000000d1";
const OTHER_SID = "22222222-aaaa-4bbb-8ccc-0000000000d2";
const HOST_SID = "22222222-aaaa-4bbb-8ccc-0000000000h1";

/** A session folder with its log, under `checkout`. */
function logFolder(checkout: string, id: string, mtimeMs?: number): string {
  const dir = path.join(checkout, ".claude", "maestro_sessions", id);
  fs.mkdirSync(dir, { recursive: true });
  const log = path.join(dir, "log.jsonl");
  fs.writeFileSync(log, "{}\n");
  if (mtimeMs !== undefined) {
    const when = new Date(mtimeMs);
    fs.utimesSync(log, when, when);
  }
  return dir;
}

describe("locateSessionLog for a Docker worker and a linked worktree (443)", () => {
  let base: string;
  let main: string;
  let home: string;

  beforeEach(() => {
    base = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-443-locate-"));
    main = path.join(base, "alpha");
    home = path.join(base, "home");
    fs.mkdirSync(path.join(main, ".git"), { recursive: true });
    fs.mkdirSync(home, { recursive: true });
    main = fs.realpathSync(main);
    createEpic(main, "billing", { goal: "g" });
    setManager(main, "billing", "bill-mgr", MGR_SID);
    addWorker(main, "billing", "w-dock", "11-y.md", undefined, { runtime: "docker", manager_approval: false });
    addWorker(main, "billing", "w-host", "12-z.md", "w1:p2", { runtime: "host", manager_approval: false });
  });

  afterEach(() => {
    fs.rmSync(base, { recursive: true, force: true });
  });

  const dockerRef = { kind: "worker" as const, key: "", worker: "w-dock" };

  it("a Docker worker with no kept transcript reads the newest session folder in its task worktree", () => {
    const wt = worktreePathFor(main, "11-y.md") as string;
    logFolder(wt, OTHER_SID, NOW - 60_000);
    logFolder(wt, DOCK_SID, NOW - 1_000);

    const loc = locateSessionLog({ ...dockerRef, key: managerKey(main, "billing") }, { panes: null, home });

    expect(loc).not.toBeNull();
    expect(loc?.sessionId).toBe(DOCK_SID);
    expect(loc?.root).toBe(fs.realpathSync(wt));
  });

  it("a Docker worker's kept transcript names its session, even over a newer folder in the worktree", () => {
    const wt = worktreePathFor(main, "11-y.md") as string;
    logFolder(wt, OTHER_SID, NOW - 1_000);
    logFolder(wt, DOCK_SID, NOW - 60_000);
    const kept = workerTranscriptDir(home, main, "w-dock");
    fs.mkdirSync(kept, { recursive: true });
    fs.writeFileSync(path.join(kept, `${DOCK_SID}.jsonl`), "{}\n");

    const loc = locateSessionLog({ ...dockerRef, key: managerKey(main, "billing") }, { panes: null, home });

    expect(loc?.sessionId).toBe(DOCK_SID);
  });

  it("a Docker worker with no worktree folder yet locates nothing", () => {
    const loc = locateSessionLog({ ...dockerRef, key: managerKey(main, "billing") }, { panes: null, home });
    expect(loc).toBeNull();
  });

  it("a host worker whose pane runs in a linked worktree reads that worktree's folder, not the main checkout's", () => {
    const wt = worktreePathFor(main, "12-z.md") as string;
    fs.mkdirSync(wt, { recursive: true });
    fs.writeFileSync(path.join(wt, ".git"), "gitdir: " + path.join(main, ".git", "worktrees", "12-z") + "\n");
    logFolder(wt, HOST_SID);
    logFolder(main, HOST_SID);
    const pane: HerdrPane = { paneId: "w1:p2", agentStatus: "working", title: "host", sessionId: HOST_SID, cwd: wt };

    const loc = locateSessionLog(
      { kind: "worker", key: managerKey(main, "billing"), worker: "w-host" },
      { panes: [pane], home }
    );

    expect(loc?.sessionId).toBe(HOST_SID);
    expect(loc?.root).toBe(fs.realpathSync(wt));
  });
});

describe("listOtherSessions with herdr available (443)", () => {
  let base: string;
  let main: string;

  beforeEach(() => {
    base = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-443-herdr-"));
    main = path.join(base, "beta");
    fs.mkdirSync(path.join(main, ".git"), { recursive: true });
    main = fs.realpathSync(main);
  });

  afterEach(() => {
    fs.rmSync(base, { recursive: true, force: true });
  });

  const listWith = (panes: HerdrPane[], worktrees: string[] = []) =>
    listOtherSessions({
      roots: [main],
      panes,
      avatars: [],
      worktreesOf: () => worktrees,
      home: base,
      now: NOW,
    });

  it("lists a session that has a live herdr pane in a known checkout, even with no heartbeat folder", () => {
    const pane: HerdrPane = { paneId: "w9:p1", agentStatus: "working", title: "solo", sessionId: DOCK_SID, cwd: main };

    const out = listWith([pane]);

    expect(out.map((s) => s.id)).toEqual([DOCK_SID]);
    expect(out[0]).toMatchObject({ paneId: "w9:p1", projectRoot: main, worktree: null });
  });

  it("does not list a pane whose session a final SessionEnd marked ended", () => {
    logFolder(main, DOCK_SID);
    endSessionState(path.join(main, ".claude"), DOCK_SID, "clear", new Date(NOW));
    const pane: HerdrPane = { paneId: "w9:p1", agentStatus: "idle", title: "ended", sessionId: DOCK_SID, cwd: main };

    expect(listWith([pane])).toEqual([]);
  });

  it("does not list a pane in a checkout that is not one of the open or recent projects", () => {
    const stranger = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-443-stranger-")));
    try {
      fs.mkdirSync(path.join(stranger, ".git"), { recursive: true });
      const pane: HerdrPane = {
        paneId: "w9:p2",
        agentStatus: "working",
        title: "x",
        sessionId: OTHER_SID,
        cwd: stranger,
      };
      expect(listWith([pane])).toEqual([]);
    } finally {
      fs.rmSync(stranger, { recursive: true, force: true });
    }
  });

  it("lists a live session of a linked worktree once, with its worktree set", () => {
    const wt = path.join(base, "beta-task-7");
    fs.mkdirSync(wt, { recursive: true });
    fs.writeFileSync(path.join(wt, ".git"), "gitdir: x\n");
    logFolder(wt, DOCK_SID);
    const hb = path.join(wt, ".claude", "maestro_sessions", DOCK_SID, SESSION_HEARTBEAT_NAME);
    fs.writeFileSync(hb, "");
    fs.utimesSync(hb, new Date(NOW - 1000), new Date(NOW - 1000));

    const out = listWith([], [wt]);

    expect(out.map((s) => s.id)).toEqual([DOCK_SID]);
    expect(out[0]).toMatchObject({ projectRoot: main, worktree: wt });
  });
});

describe("listOtherSessions with rail avatars (443)", () => {
  let base: string;
  let root: string;
  const key = () => managerKey(root, "billing");
  const wtDir = () => workerTranscriptDir(base, root, "w-dock");

  beforeEach(() => {
    base = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-443-avatar-"));
    fs.mkdirSync(path.join(base, "beta"), { recursive: true });
    root = fs.realpathSync(path.join(base, "beta"));
    fs.mkdirSync(path.join(root, ".git"), { recursive: true });
    fs.mkdirSync(path.join(root, ".claude"), { recursive: true });
    createEpic(root, "billing", { goal: "g" });
    setManager(root, "billing", "bill-mgr", MGR);
    addWorker(root, "billing", "w-host", "10-x.md", HOST_PANE_443, { runtime: "host", manager_approval: false });
    addWorker(root, "billing", "w-dock", "11-y.md", DOCK_PANE_443, { runtime: "docker", manager_approval: false });
    fs.mkdirSync(wtDir(), { recursive: true });
    fs.writeFileSync(path.join(wtDir(), DOCKW + ".jsonl"), '{"type":"user"}\n');
    for (const id of [MGR, HOSTW, DOCKW, FREE]) session2(root, id);
  });

  afterEach(() => {
    fs.rmSync(base, { recursive: true, force: true });
  });

  const pane = (paneId: string, sessionId: string): HerdrPane => ({
    paneId,
    agentStatus: "idle",
    title: paneId,
    sessionId,
    cwd: root,
  });
  const panesFor = () => [
    pane(MGR_PANE_443, MGR),
    pane(HOST_PANE_443, HOSTW),
    pane(DOCK_PANE_443, DOCKW),
    pane("w2:p9", FREE),
  ];
  const run = (avatars: { key: string; paneId: string }[]) =>
    listOtherSessions({
      roots: [root],
      panes: panesFor(),
      avatars,
      worktreesOf: () => [],
      home: base,
      now: NOW,
    }).map((s) => s.id);

  it("leaves out the rail manager's session, and its host and Docker workers' sessions", () => {
    const ids = run([{ key: key(), paneId: MGR_PANE_443 }]);
    expect(ids).toEqual([FREE]);
    expect(ids).not.toContain(MGR);
    expect(ids).not.toContain(HOSTW);
    expect(ids).not.toContain(DOCKW);
  });

  it("lists a worker whose manager is not on the rail, exactly once", () => {
    const ids = run([]);
    expect(ids.filter((id) => id === HOSTW)).toHaveLength(1);
    expect(ids.filter((id) => id === DOCKW)).toHaveLength(1);
    expect(ids.filter((id) => id === MGR)).toHaveLength(1);
    expect(ids.sort()).toEqual([MGR, HOSTW, DOCKW, FREE].sort());
  });
});

describe("a kept ended folder does not give its name to another session (443)", () => {
  it("names a live session by its own id, never by an ended session's recorded name", () => {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-443-name-"));
    try {
      fs.mkdirSync(path.join(base, "gamma"), { recursive: true });
      const root = fs.realpathSync(path.join(base, "gamma"));
      fs.mkdirSync(path.join(root, ".git"), { recursive: true });
      const cd = path.join(root, ".claude");
      fs.mkdirSync(cd, { recursive: true });
      const ENDED_NAME_SID = "31111111-aaaa-4bbb-8ccc-0000000000d1";
      const LIVE_NAME_SID = "31111111-aaaa-4bbb-8ccc-0000000000d2";
      session2(root, ENDED_NAME_SID);
      const ownerState = path.join(cd, "maestro_sessions", ENDED_NAME_SID, "session.json");
      fs.writeFileSync(
        ownerState,
        JSON.stringify({ session_name: "Billing triage", session_name_role: "manager", session_name_applied: false })
      );
      endSessionState(cd, ENDED_NAME_SID, "clear", new Date(NOW));
      expect(isSessionEnded(path.join(cd, "maestro_sessions", ENDED_NAME_SID))).toBe(true);
      session2(root, LIVE_NAME_SID);

      const out = listOtherSessions({
        roots: [root],
        panes: null,
        avatars: [],
        worktreesOf: () => [],
        home: base,
        now: NOW,
      });
      const live = out.find((s) => s.id === LIVE_NAME_SID);
      expect(live).toBeDefined();
      expect(live?.name).toBe(LIVE_NAME_SID.slice(0, 8));
      expect(out.some((s) => s.id === ENDED_NAME_SID)).toBe(false);
      expect(rederiveSessionName(cd, LIVE_NAME_SID)).toBeNull();
    } finally {
      fs.rmSync(base, { recursive: true, force: true });
    }
  });
});
