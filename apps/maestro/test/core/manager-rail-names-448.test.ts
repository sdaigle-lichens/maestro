// `448`: the rail's names (core/managers.ts ManagerAvatar.displayName / taskNumber) and the other sessions' colour
// (managerColor from the session id, the same after a restart). Real state files in a temp project, real panes via a
// fake herdr, the real snapshot. No mock of our own code.

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import type { HerdrPane, HerdrPort } from "../../src/core/herdr-client.js";
import { createEpic, setManager } from "../../src/core/epics.js";
import { sessionPathsFor } from "../../src/core/session-paths.js";
import { MANAGER_PALETTE, managerColor, snapshotManagers, type ReadMessages } from "../../src/core/managers.js";

const SID_A = "0b5e1d3a-9c2f-4a77-8d10-0123456789ab";
const SID_B = "1c6f2e4b-0d3a-4b88-9e21-1234567890bc";

let tmp: string;

function project(): string {
  const r = path.join(tmp, "alpha");
  fs.mkdirSync(path.join(r, ".git"), { recursive: true });
  return r;
}

/** A lone task's state file: its manager recorded with a name and session id, and the task file's title. */
function scope(root: string, num: string, manager: { name: string; sid: string }, title?: string) {
  const task = `${num}-task-${num}.md`;
  const dir = path.join(root, ".claude", "managed-tasks", num);
  fs.mkdirSync(dir, { recursive: true });
  const m = { name: manager.name, set_at: "2026-12-01T10:00:00.000Z", session_id: manager.sid };
  fs.writeFileSync(
    path.join(dir, "state.json"),
    JSON.stringify({
      slug: `task:${num}`,
      created_at: "2026-12-01T10:00:00.000Z",
      manager: m,
      workers: [],
      log: [],
      task,
    })
  );
  if (title !== undefined) {
    const tasks = path.join(root, ".claude", "maestro-tasks");
    fs.mkdirSync(tasks, { recursive: true });
    fs.writeFileSync(path.join(tasks, task), `# ${title}\n\nbody\n`);
  }
}

function stored(root: string, sid: string, name: string) {
  const p = sessionPathsFor(path.join(root, ".claude"), sid)!;
  fs.mkdirSync(p.dir, { recursive: true });
  fs.writeFileSync(p.state, JSON.stringify({ session_name: name, session_name_role: "manager" }));
}

async function snapFor(root: string, panes: HerdrPane[]) {
  const none: ReadMessages = async () => [];
  const herdr = { listPanes: async () => panes } as unknown as HerdrPort;
  return snapshotManagers({ herdr, openProjectRoot: root, readMessages: none, seen: {}, now: Date.now() });
}

const sessionPane = (root: string, sid: string): HerdrPane => ({
  paneId: `w1:${sid.slice(0, 4)}`,
  agentStatus: "idle",
  title: "mgr",
  sessionId: sid,
  cwd: root,
});

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-448-names-"));
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
  vi.resetModules();
});

describe("a lone-task manager's rectangle name", () => {
  it("a generated name with a lone task shows the task's title in its place, and the task number", async () => {
    const root = project();
    stored(root, SID_A, "maestro-mgr-1a2b3c4d");
    scope(root, "101", { name: "maestro-mgr-1a2b3c4d", sid: SID_A }, "Fix the login");
    const s = await snapFor(root, [sessionPane(root, SID_A)]);
    expect(s.avatars).toHaveLength(1);
    expect(s.avatars[0]).toMatchObject({ kind: "session", displayName: "Fix the login", taskNumber: "101" });
  });

  it("a given name with a lone task keeps the name and shows the task number", async () => {
    const root = project();
    stored(root, SID_A, "billing-worker");
    scope(root, "101", { name: "billing-worker", sid: SID_A }, "Fix the login");
    const s = await snapFor(root, [sessionPane(root, SID_A)]);
    expect(s.avatars[0]).toMatchObject({ displayName: "billing-worker", taskNumber: "101" });
  });

  it("a generated name with no task keeps the generated name and has no number", async () => {
    const root = project();
    stored(root, SID_A, "maestro-mgr-d07df4be");
    const s = await snapFor(root, [sessionPane(root, SID_A)]);
    expect(s.avatars[0]).toMatchObject({ displayName: "maestro-mgr-d07df4be", taskNumber: null });
  });

  it("a task file with no heading takes its file name as the title", async () => {
    const root = project();
    stored(root, SID_A, "maestro-mgr-1a2b3c4d");
    scope(root, "102", { name: "maestro-mgr-1a2b3c4d", sid: SID_A });
    const s = await snapFor(root, [sessionPane(root, SID_A)]);
    expect(s.avatars[0]).toMatchObject({ taskNumber: "102" });
    expect(String(s.avatars[0].displayName)).toContain("102");
  });

  it("an epic's rectangle is its slug, with no task number", async () => {
    const root = project();
    createEpic(root, "billing", { goal: "g" });
    setManager(root, "billing", "bill-mgr", SID_B);
    const s = await snapFor(root, [
      { paneId: "w1:p9", agentStatus: "idle", title: "bill", sessionId: SID_B, cwd: root },
    ]);
    const epic = s.avatars.find((a) => a.kind === "epic");
    expect(epic).toMatchObject({ displayName: "billing", taskNumber: null });
  });
});

describe("an other session's colour is computed from its session id", () => {
  it("the same session id gives the same palette colour across calls and across a restart (a fresh module)", async () => {
    const first = managerColor(SID_A);
    expect(MANAGER_PALETTE).toContain(first);
    expect(managerColor(SID_A)).toBe(first);
    vi.resetModules();
    const fresh = await import("../../src/core/managers.js");
    expect(fresh.managerColor(SID_A)).toBe(first);
  });

  it("different session ids may differ, and each is always a palette colour", () => {
    for (const sid of [SID_A, SID_B, "2d7a3f5c-1e4b-4c99-8f32-2345678901cd"]) {
      expect(MANAGER_PALETTE).toContain(managerColor(sid));
    }
  });
});
