// `190` (round 2): the paths the first 190 test left open, run from a SUBFOLDER of the checkout with the
// real plugin scripts, real session files and a real epic tracker. Covers the escalation-answer
// recorder (177), SendMessage to a manager and to a non-manager at a manager review, the gate's
// fail-closed path when its bundle is missing, and the channel guard's meeting directory when it is a
// symlink.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

import { sessionPathsFor } from "../../src/core/session-paths.js";
import {
  escalationMarker,
  projectKeyFor,
  readApproval,
  readPendingEscalation,
  writePendingEscalation,
} from "../../src/core/manager-approval.js";
import { pinnedEnv } from "../helpers/env.js";

const scripts = path.resolve(__dirname, "../../../../plugins/maestro/scripts");
const GATE = path.join(scripts, "maestro-human-review-gate.js");
const WRITE_GUARD = path.join(scripts, "maestro-channel-write-guard.js");

const TASK = "190-foo.md";
const EPIC = "e190";
const MANAGER = "maestro-mgr-abcd1234";
const COMMIT = "4ff5480";
const MANAGER_SID = "mgr-190-session";
const WORKER_SID = "worker-190-session";
const REVIEW_STATE = {
  active_task: TASK,
  workflow: "Feature",
  plan: {
    steps: [
      { label: "@backend", status: "done" },
      { label: "manager review", status: "pending" },
    ],
  },
};

let tmp: string;
let root: string;
let approvals: string;

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-190-rec-")));
  root = path.join(tmp, "proj");
  approvals = path.join(tmp, "approvals");
  fs.mkdirSync(path.join(root, ".claude", "maestro-tasks"), { recursive: true });
  fs.mkdirSync(path.join(root, "apps", "web"), { recursive: true });
  fs.writeFileSync(path.join(root, ".claude", "maestro.json"), JSON.stringify({ version: 3, manager_approval: true }));
  fs.writeFileSync(
    path.join(root, ".claude", "maestro-tasks", "status.json"),
    JSON.stringify({ [TASK]: { status: "ready", epic: EPIC } })
  );
  const epicDir = path.join(root, ".claude", "epics", EPIC);
  fs.mkdirSync(epicDir, { recursive: true });
  fs.writeFileSync(
    path.join(epicDir, "state.json"),
    JSON.stringify({ created_at: "2026-01-01T00:00:00.000Z", manager: { name: MANAGER }, workers: [], log: [] })
  );
});
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

function writeSession(sid: string, state: object) {
  const p = sessionPathsFor(path.join(root, ".claude"), sid)!;
  fs.mkdirSync(p.dir, { recursive: true });
  fs.writeFileSync(p.state, JSON.stringify(state));
  return p;
}

function runHook(script: string, payload: object, projectDir: string | null = root) {
  const env = pinnedEnv(tmp, { MAESTRO_APPROVALS_DIR: approvals });
  if (projectDir) env.CLAUDE_PROJECT_DIR = projectDir;
  else delete env.CLAUDE_PROJECT_DIR;
  return spawnSync("node", [script], { input: JSON.stringify(payload), encoding: "utf8", env });
}

const decisionOf = (stdout: string) => (stdout ? JSON.parse(stdout).hookSpecificOutput : null);

const gate = (cwd: string, sid: string, tool: string, extra: object = {}) =>
  decisionOf(
    runHook(GATE, {
      cwd,
      session_id: sid,
      hook_event_name: "PreToolUse",
      tool_name: tool,
      tool_input: {},
      ...extra,
    }).stdout
  );

const key = () => ({ project: projectKeyFor(root), epic: EPIC, task: TASK, stop: "commit" as const });

function answerPayload(cwd: string, sid: string, answer: string) {
  const question = `${escalationMarker(TASK, "commit")} Approve the commit ${COMMIT} for ${TASK}?`;
  return {
    cwd,
    session_id: sid,
    hook_event_name: "PostToolUse",
    tool_name: "AskUserQuestion",
    tool_input: { questions: [{ question }] },
    tool_response: { answers: { [question]: answer } },
  };
}

describe("the escalation answer is recorded from a subfolder (190, 177)", () => {
  beforeEach(() => {
    writeSession(MANAGER_SID, { session_name: MANAGER, session_name_role: "manager" });
    writePendingEscalation(approvals, key(), COMMIT, "security-finding");
  });

  it.each([".", "apps/web"])("records the manager's Approve when the session runs from %s", (sub) => {
    runHook(GATE, answerPayload(path.join(root, sub), MANAGER_SID, "Approve"));
    expect(readApproval(approvals, key())).toMatchObject({
      source: "user",
      decision: "approved",
      commit: COMMIT,
      answer: "Approve",
    });
    expect(readPendingEscalation(approvals, key())).toBeNull();
  });

  it("records nothing for a worker session in a subfolder, and leaves the escalation waiting", () => {
    writeSession(WORKER_SID, { session_name: "maestro-worker123" });
    runHook(GATE, answerPayload(path.join(root, "apps", "web"), WORKER_SID, "Approve"));
    expect(readApproval(approvals, key())).toBeNull();
    expect(readPendingEscalation(approvals, key())).not.toBeNull();
  });

  it("records nothing for a free-text answer, and leaves the escalation waiting", () => {
    runHook(GATE, answerPayload(path.join(root, "apps", "web"), MANAGER_SID, "maybe later"));
    expect(readApproval(approvals, key())).toBeNull();
    expect(readPendingEscalation(approvals, key())).not.toBeNull();
  });
});

describe("SendMessage and AskUserQuestion at a manager review from a subfolder (190)", () => {
  const cwd = () => path.join(root, "apps", "web");
  const reviewFile = () => path.join(root, ".claude", "maestro-tasks", "190-foo.review.md");

  beforeEach(() => {
    writeSession(WORKER_SID, REVIEW_STATE);
  });

  it("does not gate a SendMessage to a non-manager", () => {
    expect(
      gate(cwd(), WORKER_SID, "SendMessage", { tool_input: { to: "worker-a [3fa9c1]", message: "x" } })
    ).toBeNull();
  });

  it("denies a SendMessage to the epic manager (listing ref included) until the review file exists", () => {
    const out = gate(cwd(), WORKER_SID, "SendMessage", { tool_input: { to: `${MANAGER} [abc123]`, message: "x" } });
    expect(out?.permissionDecision).toBe("deny");
    expect(out?.permissionDecisionReason).toContain(reviewFile());
    fs.writeFileSync(reviewFile(), "## Goal\n");
    expect(gate(cwd(), WORKER_SID, "SendMessage", { tool_input: { to: MANAGER, message: "x" } })).toBeNull();
  });

  it("denies an AskUserQuestion at a manager review from a subfolder (the escalation case)", () => {
    expect(gate(cwd(), WORKER_SID, "AskUserQuestion")?.permissionDecision).toBe("deny");
  });

  it("asks, rather than passing a SendMessage, when the epic manager cannot be found", () => {
    fs.rmSync(path.join(root, ".claude", "epics", EPIC, "state.json"));
    const out = gate(cwd(), WORKER_SID, "SendMessage", { tool_input: { to: "worker-a", message: "x" } });
    expect(out?.permissionDecision).toBe("ask");
  });
});

describe("the gate fails closed when it throws (190)", () => {
  // A copy of the script with no `lib/` beside it: its require of the session bundle throws, which is
  // the failure the hook's own catch must answer.
  let broken: string;
  beforeEach(() => {
    broken = path.join(tmp, "broken", "scripts");
    fs.mkdirSync(broken, { recursive: true });
    fs.copyFileSync(GATE, path.join(broken, "maestro-human-review-gate.js"));
  });

  it("asks from a subfolder of a Maestro project when the gate cannot run", () => {
    const r = runHook(path.join(broken, "maestro-human-review-gate.js"), {
      cwd: path.join(root, "apps", "web"),
      session_id: WORKER_SID,
      hook_event_name: "PreToolUse",
      tool_name: "AskUserQuestion",
      tool_input: {},
    });
    expect(r.status).toBe(0);
    const out = decisionOf(r.stdout);
    expect(out?.permissionDecision).toBe("ask");
    expect(out?.permissionDecisionReason).toContain("the check failed");
  });

  it("stays silent when the gate cannot run outside any Maestro project", () => {
    const plain = path.join(tmp, "plain");
    fs.mkdirSync(plain);
    const r = runHook(
      path.join(broken, "maestro-human-review-gate.js"),
      { cwd: plain, hook_event_name: "PreToolUse", tool_name: "AskUserQuestion", tool_input: {} },
      null
    );
    expect(r.stdout).toBe("");
  });
});

describe("the channel guard's meeting directory from a subfolder (190)", () => {
  const guard = (cwd: string, file: string, agent?: string) =>
    runHook(WRITE_GUARD, {
      session_id: WORKER_SID,
      hook_event_name: "PreToolUse",
      cwd,
      agent_type: agent,
      tool_name: "Write",
      tool_input: { file_path: file },
    }).stdout;
  let sessDir: string;
  beforeEach(() => {
    sessDir = writeSession(WORKER_SID, {
      meeting: { id: "m1", mode: "review", dir: "meeting", participants: ["backend"] },
    }).dir;
    fs.mkdirSync(path.join(sessDir, "meeting", "round-1"), { recursive: true });
  });

  it("lets a participant write inside the real meeting directory from a subfolder", () => {
    expect(
      guard(path.join(root, "apps", "web"), path.join(sessDir, "meeting", "round-1", "backend.json"), "backend")
    ).toBe("");
  });

  it("denies a participant's write outside the meeting directory from a subfolder", () => {
    expect(guard(path.join(root, "apps", "web"), path.join(root, "apps", "x.ts"), "backend")).toContain('"deny"');
  });

  it("denies every write when the meeting directory is a symlink, from a subfolder", () => {
    const elsewhere = path.join(tmp, "elsewhere");
    fs.mkdirSync(elsewhere);
    fs.rmSync(path.join(sessDir, "meeting"), { recursive: true });
    fs.symlinkSync(elsewhere, path.join(sessDir, "meeting"), "dir");
    const cwd = path.join(root, "apps", "web");
    expect(guard(cwd, path.join(sessDir, "meeting", "round-1", "backend.json"), "backend")).toContain('"deny"');
    expect(guard(cwd, path.join(elsewhere, "backend.json"), "backend")).toContain('"deny"');
  });
});
