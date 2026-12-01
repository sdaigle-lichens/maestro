// `194`: a host worker falls back by itself to asking in its own session when its manager session is
// not open, without anyone passing `--unreachable`; both `approval-request` and the review gate say
// so. A containerized worker cannot tell and keeps waiting until `--unreachable` is run. Real plugin
// scripts, real session files and heartbeats, a real epic tracker.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

import { sessionPathsFor } from "../../src/core/session-paths.js";
import { pinnedEnv } from "../helpers/env.js";

const scripts = path.resolve(__dirname, "../../../../plugins/maestro/scripts");
const GATE = path.join(scripts, "maestro-human-review-gate.js");
const CLI = path.join(scripts, "maestro-epic.cjs");

const TASK = "194-foo.md";
const EPIC = "e194";
const MANAGER = "maestro-mgr-abcd1234";
const MANAGER_SID = "mgr-194-session";
const WORKER_SID = "worker-194-session";
const COMMIT = "4ff5480";
const REQUEST = ["approval-request", "--task", TASK, "--stop", "human review", "--commit", COMMIT, "--from", "w-194"];
const CHECK = ["approval-check", "--task", TASK, "--stop", "human review", "--commit", COMMIT];

let tmp: string;
let root: string;

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-194-live-")));
  root = path.join(tmp, "proj");
  const tasks = path.join(root, ".claude", "maestro-tasks");
  fs.mkdirSync(tasks, { recursive: true });
  fs.writeFileSync(
    path.join(root, ".claude", "maestro.json"),
    JSON.stringify({ version: 3, approvals_in_manager: true })
  );
  fs.writeFileSync(path.join(tasks, "status.json"), JSON.stringify({ [TASK]: { status: "ready", epic: EPIC } }));
  fs.writeFileSync(path.join(tasks, TASK.replace(/\.md$/, ".review.md")), "# Review\n");
  const epicDir = path.join(root, ".claude", "epics", EPIC);
  fs.mkdirSync(epicDir, { recursive: true });
  fs.writeFileSync(
    path.join(epicDir, "state.json"),
    JSON.stringify({ created_at: "2026-01-01T00:00:00.000Z", manager: { name: MANAGER }, workers: [], log: [] })
  );
  writeSession(WORKER_SID, {
    active_task: TASK,
    workflow: "Feature",
    plan: {
      steps: [
        { label: "@backend", status: "done" },
        { label: "human review", status: "pending" },
      ],
    },
  });
});
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

function writeSession(sid: string, state: object) {
  const p = sessionPathsFor(path.join(root, ".claude"), sid)!;
  fs.mkdirSync(p.dir, { recursive: true });
  fs.writeFileSync(p.state, JSON.stringify(state));
  return p;
}

/** The manager's session, with a heartbeat last touched `ageMs` ago. */
function managerSession(ageMs: number) {
  const p = writeSession(MANAGER_SID, { session_name: MANAGER, session_name_role: "manager" });
  const heartbeat = path.join(p.dir, "heartbeat");
  fs.writeFileSync(heartbeat, "");
  const at = new Date(Date.now() - ageMs);
  fs.utimesSync(heartbeat, at, at);
}

function env(runtime?: "docker") {
  const out = pinnedEnv(tmp, { MAESTRO_APPROVALS_DIR: path.join(tmp, "approvals") });
  out.CLAUDE_PROJECT_DIR = root;
  if (runtime) out.MAESTRO_WORKER_RUNTIME = runtime;
  else delete out.MAESTRO_WORKER_RUNTIME;
  return out;
}

const cli = (args: string[], runtime?: "docker") =>
  spawnSync("node", [CLI, ...args], { cwd: root, encoding: "utf8", env: env(runtime) });

function gate(runtime?: "docker"): string | null {
  const payload = {
    cwd: root,
    session_id: WORKER_SID,
    hook_event_name: "PreToolUse",
    tool_name: "AskUserQuestion",
    tool_input: { questions: [{ question: "Approve the work?" }] },
  };
  const out = spawnSync("node", [GATE], { input: JSON.stringify(payload), encoding: "utf8", env: env(runtime) });
  return out.stdout ? JSON.parse(out.stdout).hookSpecificOutput.permissionDecision : null;
}

describe("a host worker and its manager's liveness (194)", () => {
  it("asks the manager while the manager session is open", () => {
    managerSession(0);
    expect(gate()).toBe("deny");
    expect(cli(CHECK).stdout).toMatch(/^NOT APPROVED/);
    const request = cli(REQUEST);
    expect(request.status).toBe(0);
    expect(request.stdout).toContain("approval request");
    expect(request.stdout).not.toContain("FALLBACK");
  });

  it.each([
    ["its heartbeat went stale", () => managerSession(60 * 60 * 1000)],
    ["no session records its name", () => {}],
  ])("asks in its own session when %s, without --unreachable", (_why, arrange) => {
    arrange();
    const request = cli(REQUEST);
    expect(request.status).toBe(4);
    expect(request.stdout).toContain(`FALLBACK: the manager session "${MANAGER}" is not open`);
    expect(cli(CHECK).stdout).toMatch(/^NOT-APPLICABLE/);
    expect(gate()).toBeNull();
  });

  it("stops being blocked when the manager dies after the request", () => {
    managerSession(0);
    expect(gate()).toBe("deny");
    managerSession(60 * 60 * 1000);
    expect(gate()).toBeNull();
  });
});

describe("a containerized worker with a dead manager (194, accepted limit)", () => {
  it("keeps waiting until --unreachable is run in its pane", () => {
    const request = cli(REQUEST, "docker");
    expect(request.stdout).toContain("--unreachable");
    expect(request.stdout).not.toContain("FALLBACK");
    expect(gate("docker")).toBe("deny");
    expect(cli([...REQUEST, "--unreachable"], "docker").stdout).toContain("FALLBACK");
    expect(gate("docker")).toBeNull();
  });
});
