// `448`: the blocked-worker count on the rail (core/manager-blocked-workers.ts liveWorkersOf, injected as
// snapshotManagers' workersOf). Real epic state in a temp project (addWorker / finishWorker), the real live-pane check
// and the real snapshot, a fake herdr pane list. No page is read: readMessages returns nothing.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import type { HerdrPane, HerdrPort } from "../../src/core/herdr-client.js";
import { addWorker, createEpic, finishWorker, setManager } from "../../src/core/epics.js";
import { liveWorkersOf } from "../../src/core/manager-blocked-workers.js";
import { managerKey, snapshotManagers, type ReadMessages } from "../../src/core/managers.js";

const MANAGER_PANE = "w1:p1";
const HOST_PANE = "w1:p2";
const SID = "5a1f0c2e-7b3d-4e8a-9c61-0d2e4f6a8b10";
const SID_HOST = "6b2a1d3f-8c4e-4f9b-8d72-1e3f5a7b9c21";

let tmp: string;
let root: string;
let other: string;
let key: string;

function project(name: string): string {
  const r = path.join(tmp, name);
  fs.mkdirSync(path.join(r, ".git"), { recursive: true });
  return r;
}

function panes(over: Partial<Record<string, Partial<HerdrPane>>> = {}, extra: HerdrPane[] = []): HerdrPane[] {
  const base: HerdrPane[] = [
    { paneId: MANAGER_PANE, agentStatus: "idle", title: "mgr", sessionId: SID, cwd: root },
    { paneId: HOST_PANE, agentStatus: "blocked", title: "host", sessionId: SID_HOST, cwd: root },
  ];
  return [...base.map((p) => ({ ...p, ...(over[p.paneId] ?? {}) })), ...extra];
}

const none: ReadMessages = async () => [];

function snap(list: HerdrPane[] | null, workersOf: (k: string, p: HerdrPane[]) => unknown[] = liveWorkersOf as never) {
  const herdr = { listPanes: async () => list } as unknown as HerdrPort;
  return snapshotManagers({
    herdr,
    openProjectRoot: root,
    readMessages: none,
    seen: {},
    now: Date.now(),
    workersOf: workersOf as never,
  });
}

async function avatarOf(list: HerdrPane[] | null, workersOf?: (k: string, p: HerdrPane[]) => unknown[]) {
  const s = await snap(list, workersOf);
  if (s.herdr !== "ok") throw new Error("herdr not ok");
  const a = s.avatars.find((x) => x.key === key);
  if (!a) throw new Error("manager avatar missing");
  return a;
}

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-448-bw-"));
  root = project("alpha");
  other = project("beta");
  createEpic(root, "billing", { goal: "g" });
  setManager(root, "billing", "bill-mgr", SID);
  key = managerKey(root, "billing");
  addWorker(root, "billing", "w-host", "10-x.md", HOST_PANE, { runtime: "host", manager_approval: false });
});
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

describe("the blocked count: a worker counts when its live pane is blocked", () => {
  it("liveWorkersOf lists the ongoing worker with its pane's state", () => {
    expect(liveWorkersOf(key, panes())).toEqual([{ name: "w-host", state: "blocked" }]);
  });

  it("the rail's snapshot shows the count and the worker, without any page read", async () => {
    const a = await avatarOf(panes());
    expect(a.blockedWorkers).toBe(1);
    expect(a.workers).toEqual([{ name: "w-host", state: "blocked" }]);
  });

  it("the count drops to 0 at the next snapshot after the worker is unblocked", async () => {
    expect((await avatarOf(panes())).blockedWorkers).toBe(1);
    const a = await avatarOf(panes({ [HOST_PANE]: { agentStatus: "working" } }));
    expect(a.blockedWorkers).toBe(0);
  });

  it("the count drops to 0 at the next snapshot after the worker finishes", async () => {
    expect((await avatarOf(panes())).blockedWorkers).toBe(1);
    finishWorker(root, "billing", "w-host");
    expect((await avatarOf(panes())).blockedWorkers).toBe(0);
  });

  it("an unknown manager key has no workers", () => {
    expect(liveWorkersOf("/nowhere#none", panes())).toEqual([]);
  });
});

describe("a worker does not count when its pane is wrong", () => {
  it("its recorded pane is the manager's own pane", () => {
    addWorker(root, "billing", "w-own", "11-y.md", MANAGER_PANE, { runtime: "host", manager_approval: false });
    expect(liveWorkersOf(key, panes()).map((w) => w.name)).toEqual(["w-host"]);
  });

  it("its pane is shared with another unfinished worker: neither counts", () => {
    addWorker(root, "billing", "w-twin", "12-z.md", HOST_PANE, { runtime: "host", manager_approval: false });
    expect(liveWorkersOf(key, panes())).toEqual([]);
  });

  it("its pane is in another checkout", () => {
    const otherPane = "w1:p9";
    addWorker(root, "billing", "w-elsewhere", "13-q.md", otherPane, { runtime: "host", manager_approval: false });
    const list = panes({}, [{ paneId: otherPane, agentStatus: "blocked", title: "x", sessionId: null, cwd: other }]);
    expect(liveWorkersOf(key, list).map((w) => w.name)).toEqual(["w-host"]);
  });

  it("no pane recorded, or the recorded pane is gone from herdr", () => {
    addWorker(root, "billing", "w-nopane", "14-n.md", undefined, { runtime: "host", manager_approval: false });
    addWorker(root, "billing", "w-gone", "15-g.md", "w1:p99", { runtime: "host", manager_approval: false });
    expect(liveWorkersOf(key, panes()).map((w) => w.name)).toEqual(["w-host"]);
  });

  it("herdr unavailable: the snapshot has no workers and the count is 0", async () => {
    const s = await snap(null);
    expect(s.herdr).not.toBe("ok");
    expect(liveWorkersOf(key, [])).toEqual([]);
  });
});

describe("a failing count reads as none", () => {
  it("a workersOf that throws gives the manager no workers and a count of 0", async () => {
    const a = await avatarOf(panes(), () => {
      throw new Error("boom");
    });
    expect(a.blockedWorkers).toBe(0);
    expect(a.workers).toEqual([]);
  });
});
