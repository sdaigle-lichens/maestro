// `194`: approvals_in_manager, end to end over the real plugin scripts (the review gate hook, the
// PostToolUse recording hook and the epic CLI) against a real git checkout. Each stop a host worker
// has (human review, commit, merge) is asked in the manager session and settled by the user's
// recorded answer; a rejection stops the worker with the user's reason; with the setting off, or no
// live manager, the worker asks in its own session; a containerized worker does not ask a second time;
// a record the recording hook did not sign is refused; the setting is recorded per worker at launch.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";

import { sessionPathsFor } from "../../src/core/session-paths.js";
import { addWorker } from "../../src/core/epics.js";
import { mergeSlice } from "../../src/core/config.js";
import {
  approvalFile,
  ensureSigningKey,
  projectKeyFor,
  readApproval,
  writeApproval,
  type ApprovalStop,
} from "../../src/core/manager-approval.js";
import { pinnedEnv } from "../helpers/env.js";
import { hookProofEnv } from "../helpers/hook-proof.js";
import { runScript } from "../helpers/run-script.js";

const scripts = path.resolve(__dirname, "../../../../plugins/maestro/scripts");
const GATE = path.join(scripts, "maestro-human-review-gate.js");
const CLI = path.join(scripts, "maestro-epic.cjs");

const TASK = "194-foo.md";
const EPIC = "e194";
const MANAGER = "maestro-mgr-abcd1234";
const MANAGER_SID = "mgr-194-stops";
const WORKER_SID = "worker-194-stops";
const REJECT_REASON = "the tests do not cover the new branch";

type Stop = "human review" | "commit" | "merge";
const STOPS: Stop[] = ["human review", "commit", "merge"];

/** The question a worker asks at each stop: the review question, or a commit / merge prompt. */
const PROMPT: Record<Stop, { question: string; options: string[] }> = {
  "human review": { question: "Approve the review of 194-foo.md?", options: ["Approve", "Reject"] },
  commit: { question: "Commit with this message?", options: ["Yes", "No"] },
  merge: { question: "Merge 194-foo.md into main?", options: ["Yes", "No"] },
};

let tmp: string;
let root: string;
let commit: string;

const approvalsDir = () => path.join(tmp, "approvals");

function env(runtime?: "docker") {
  const out = pinnedEnv(tmp, { MAESTRO_APPROVALS_DIR: approvalsDir() });
  out.CLAUDE_PROJECT_DIR = root;
  if (runtime) Object.assign(out, { MAESTRO_WORKER_RUNTIME: runtime, ...hookProofEnv(root) });
  else delete out.MAESTRO_WORKER_RUNTIME;
  return out;
}

const git = (...args: string[]) =>
  spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-C", root, ...args], {
    encoding: "utf8",
    env: env(),
  }).stdout.trim();

function writeSession(sid: string, state: object) {
  const p = sessionPathsFor(path.join(root, ".claude"), sid)!;
  fs.mkdirSync(p.dir, { recursive: true });
  fs.writeFileSync(p.state, JSON.stringify(state));
  return p;
}

/** The manager's session, its heartbeat last touched `ageMs` ago. */
function managerSession(ageMs: number) {
  const p = writeSession(MANAGER_SID, { session_name: MANAGER, session_name_role: "manager" });
  const heartbeat = path.join(p.dir, "heartbeat");
  fs.writeFileSync(heartbeat, "");
  const at = new Date(Date.now() - ageMs);
  fs.utimesSync(heartbeat, at, at);
}

/** The worker is at `stop`: its plan's next step is that stop, with the work before it done. */
function workerAt(stop: Stop) {
  writeSession(WORKER_SID, {
    active_task: TASK,
    workflow: "Feature",
    plan: {
      steps: [
        { label: "@backend", status: "done" },
        { label: stop, status: "pending" },
      ],
    },
  });
}

const cli = (args: string[], runtime?: "docker") =>
  runScript([CLI, ...args], { cwd: root, encoding: "utf8", env: env(runtime) });

const check = (stop: Stop, runtime?: "docker") =>
  cli(["approval-check", "--task", TASK, "--stop", stop, "--commit", commit], runtime);
const request = (stop: Stop, runtime?: "docker", extra: string[] = []) =>
  cli(["approval-request", "--task", TASK, "--stop", stop, "--commit", commit, "--from", "w-194", ...extra], runtime);
const escalate = (stop: Stop, reason = "user-approval") =>
  cli(["approval-escalate", "--task", TASK, "--stop", stop, "--commit", commit, "--reason", reason]);

/** Run a hook script with a payload; returns the PreToolUse decision, or null when it allows. */
function hook(payload: Record<string, unknown>, runtime?: "docker") {
  const out = runScript([GATE], {
    input: JSON.stringify({ cwd: root, hook_event_name: "PreToolUse", ...payload }),
    encoding: "utf8",
    env: env(runtime),
  });
  return out.stdout
    ? (JSON.parse(out.stdout).hookSpecificOutput as { permissionDecision: string; permissionDecisionReason: string })
    : null;
}

/** The worker's own AskUserQuestion at a stop: the gate's decision. */
function workerAsks(stop: Stop, runtime?: "docker") {
  const p = PROMPT[stop];
  return hook(
    {
      session_id: WORKER_SID,
      tool_name: "AskUserQuestion",
      tool_input: { questions: [{ question: p.question, options: p.options.map((label) => ({ label })) }] },
    },
    runtime
  );
}

/** The manager asks the user the escalation question it was given; the gate must let the manager ask it. */
function managerAsks(question: string) {
  return hook({
    session_id: MANAGER_SID,
    tool_name: "AskUserQuestion",
    tool_input: { questions: [{ question, options: [{ label: "Approve" }, { label: "Reject" }] }] },
  });
}

/** The recording hook (PostToolUse, manager session) after the user answered `answer` to `question`. */
function userAnswered(question: string, answer: string) {
  runScript([GATE], {
    input: JSON.stringify({
      cwd: root,
      session_id: MANAGER_SID,
      hook_event_name: "PostToolUse",
      tool_name: "AskUserQuestion",
      tool_input: { questions: [{ question }] },
      tool_response: { answers: { [question]: answer } },
    }),
    encoding: "utf8",
    env: env(),
  });
}

/** The escalation question the manager's approval-escalate printed (its marker included). */
function escalationQuestion(stdout: string): string {
  const m = stdout.match(/^\s*(\[approval-escalation:[^\n]*)$/m);
  if (!m) throw new Error(`no escalation question in: ${stdout}`);
  return m[1].trim();
}

const key = (stop: ApprovalStop) => ({ project: projectKeyFor(root), epic: EPIC, task: TASK, stop });

/** Escalate `stop` and have the user approve (or reject) it through the manager session. */
function userDecides(stop: Stop, answer: string) {
  const esc = escalate(stop);
  expect(esc.status).toBe(0);
  const question = escalationQuestion(esc.stdout);
  expect(managerAsks(question)).toBeNull();
  userAnswered(question, answer);
  return question;
}

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-194-stops-")));
  root = path.join(tmp, "proj");
  fs.mkdirSync(root, { recursive: true });
  spawnSync("git", ["init", "-q", "-b", "main", root], { env: env() });
  fs.writeFileSync(path.join(root, "README.md"), "# proj\n");
  git("add", "README.md");
  git("commit", "-q", "-m", "init");
  commit = git("rev-parse", "HEAD");

  const tasks = path.join(root, ".claude", "maestro-tasks");
  fs.mkdirSync(tasks, { recursive: true });
  fs.writeFileSync(
    path.join(root, ".claude", "maestro.json"),
    JSON.stringify({ version: 3, approvals_in_manager: true })
  );
  fs.writeFileSync(path.join(tasks, "status.json"), JSON.stringify({ [TASK]: { status: "ready", epic: EPIC } }));
  fs.writeFileSync(path.join(tasks, "194-foo.review.md"), "# Review\n");
  const epicDir = path.join(root, ".claude", "epics", EPIC);
  fs.mkdirSync(epicDir, { recursive: true });
  fs.writeFileSync(
    path.join(epicDir, "state.json"),
    JSON.stringify({ created_at: "2026-01-01T00:00:00.000Z", manager: { name: MANAGER }, workers: [], log: [] })
  );
  managerSession(0);
});

afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

describe("a host worker's approval stops are asked in the manager session (194)", () => {
  it.each(STOPS)("the %s stop: asked by the manager, settled by the user's answer, never asked again", (stop) => {
    workerAt(stop);

    // The worker's own prompt is held back before anything is recorded.
    const held = workerAsks(stop);
    expect(held?.permissionDecision).toBe("deny");

    // The worker has no answer yet, so it writes its request to the manager's inbox.
    const first = check(stop);
    expect(first.status).toBe(2);
    expect(first.stdout).toMatch(/^NOT APPROVED \(missing\)/);
    const asked = request(stop);
    expect(asked.status).toBe(0);
    expect(asked.stdout).not.toContain("FALLBACK");
    const saved = /saved \((.+?)\)/.exec(asked.stdout)?.[1];
    expect(saved && fs.readFileSync(saved, "utf8")).toMatch(new RegExp(`Approval request:[\\s\\S]*${commit}`));

    // The manager asks the user (the gate lets the manager ask the marked question); the user approves.
    const question = userDecides(stop, "Approve");
    expect(question).toContain(`approval-escalation:${TASK}`);
    const record = readApproval(approvalsDir(), key(stop));
    expect(record).toMatchObject({ source: "user", decision: "approved", stop, commit });
    expect(typeof record?.signature).toBe("string");

    // The worker proceeds on the recorded answer: its check passes and its own prompt is still refused.
    const ok = check(stop);
    expect(ok.status).toBe(0);
    expect(ok.stdout).toMatch(/^APPROVED/);
    expect(ok.stdout).toContain("Do not ask the user again");
    const denied = workerAsks(stop);
    expect(denied?.permissionDecision).toBe("deny");
    expect(denied?.permissionDecisionReason).toContain("Do not ask the user again");
    expect(request(stop).stdout).toMatch(/^APPROVED/);
  });

  it.each(STOPS)("the %s stop: a rejection stops the worker and returns the user's reason", (stop) => {
    workerAt(stop);
    userDecides(stop, `Reject: ${REJECT_REASON}`);

    const checked = check(stop);
    expect(checked.status).toBe(2);
    expect(checked.stdout).toMatch(/^NOT APPROVED \(rejected\)/);
    expect(checked.stdout).toContain(REJECT_REASON);
    expect(checked.stdout).toContain("requested changes");

    const denied = workerAsks(stop);
    expect(denied?.permissionDecision).toBe("deny");
    expect(denied?.permissionDecisionReason).toContain(REJECT_REASON);

    // A rejection does not settle the stop: the worker may send a new request after its changes.
    const again = request(stop);
    expect(again.status).toBe(0);
    expect(again.stdout).not.toContain("APPROVED:");
  });

  it("a worker's approval-escalate is never a user's answer: the manager's own approve is refused on the host", () => {
    workerAt("commit");
    const refused = cli(["approve", "--task", TASK, "--stop", "commit", "--commit", commit, "--decision", "approved"]);
    expect(refused.status).not.toBe(0);
    expect(refused.stderr + refused.stdout).toContain("the user answers this worker's stops");
    expect(readApproval(approvalsDir(), key("commit"))).toBeNull();
  });
});

describe("with the setting off, or no live manager, a host worker asks in its own session (194)", () => {
  it.each(STOPS)("setting off, the %s stop is asked as before", (stop) => {
    fs.writeFileSync(path.join(root, ".claude", "maestro.json"), JSON.stringify({ version: 3 }));
    workerAt(stop);
    expect(check(stop).status).toBe(4);
    expect(check(stop).stdout).toMatch(/^NOT-APPLICABLE/);
    const asked = request(stop);
    expect(asked.status).toBe(4);
    expect(asked.stdout).toContain("FALLBACK");
    expect(workerAsks(stop)).toBeNull();
  });

  const noLive: Array<[string, () => void]> = [
    ["the manager's heartbeat is stale", () => managerSession(60 * 60 * 1000)],
    [
      "no session records the manager's name",
      () => fs.rmSync(sessionPathsFor(path.join(root, ".claude"), MANAGER_SID)!.dir, { recursive: true, force: true }),
    ],
  ];
  it.each(STOPS.flatMap((s) => noLive.map(([why, arrange]) => [s, why, arrange] as const)))(
    "%s stop, when %s: the worker falls back by itself and asks in its own session",
    (stop, _why, arrange) => {
      arrange();
      workerAt(stop);
      expect(check(stop).status).toBe(4);
      const asked = request(stop);
      expect(asked.status).toBe(4);
      expect(asked.stdout).toContain(`FALLBACK: the manager session "${MANAGER}" is not open`);
      expect(workerAsks(stop)).toBeNull();
    }
  );
});

describe("a containerized worker does not ask a second time after the user answered (194)", () => {
  // A containerized worker runs in its task worktree (the sibling `<repo>-task-<n>`); its commit is
  // that worktree's HEAD, which is how the gate matches a recorded answer.
  beforeEach(() => {
    git("worktree", "add", "-q", "-b", "task-194", `${root}-task-194`);
  });

  it.each(STOPS)("the %s stop: a recorded user answer denies the worker's own prompt", (stop) => {
    workerAt(stop);
    expect(workerAsks(stop, "docker")?.permissionDecision).toBe("deny");
    userDecides(stop, "Approve");
    expect(check(stop, "docker").stdout).toMatch(/^APPROVED/);

    const denied = workerAsks(stop, "docker");
    expect(denied?.permissionDecision).toBe("deny");
    expect(denied?.permissionDecisionReason).toContain("recorded answer approves");
    expect(denied?.permissionDecisionReason).not.toContain("No recorded user answer");
  });

  it("with only manager_approval on, a recorded user answer still denies the commit prompt", () => {
    fs.writeFileSync(
      path.join(root, ".claude", "maestro.json"),
      JSON.stringify({ version: 3, approvals_in_manager: false, worker_runtime: "docker", manager_approval: true })
    );
    workerAt("commit");
    userDecides("commit", "Approve");
    const denied = workerAsks("commit", "docker");
    expect(denied?.permissionDecision).toBe("deny");
    expect(denied?.permissionDecisionReason).toContain("recorded answer approves");
  });

  // Expected to fail until fixed: with no task worktree the container has no commit, so the gate cannot
  // match the recorded answer. It still holds the stop, but its reason says no answer was recorded.
  it("with no task worktree, the gate still holds the stop and does not claim that no answer was recorded", () => {
    git("worktree", "remove", "--force", `${root}-task-194`);
    workerAt("commit");
    userDecides("commit", "Approve");
    const held = workerAsks("commit", "docker");
    expect(held?.permissionDecision).toBe("deny");
    expect(held?.permissionDecisionReason).not.toContain("No recorded user answer");
  });
});

describe("a forged or re-used approval record is refused (194)", () => {
  function plantRecord(stop: Stop, extra: Parameters<typeof writeApproval>[1] extends infer I ? Partial<I> : never) {
    return writeApproval(approvalsDir(), {
      ...key(stop),
      commit,
      decision: "approved",
      source: "user",
      ...extra,
    } as Parameters<typeof writeApproval>[1]).file;
  }

  it("an unsigned user record is refused by the check and the gate", () => {
    workerAt("commit");
    plantRecord("commit", {});
    const checked = check("commit");
    expect(checked.status).toBe(2);
    expect(checked.stdout).toMatch(/^NOT APPROVED \(unsigned\)/);
    expect(workerAsks("commit")?.permissionDecisionReason).toContain("not signed");
  });

  it("a user record signed with a different key is refused", () => {
    workerAt("merge");
    const other = crypto.generateKeyPairSync("ed25519").privateKey;
    plantRecord("merge", { signWith: other });
    expect(check("merge").stdout).toMatch(/^NOT APPROVED \(unsigned\)/);
  });

  it("a genuine signed record changed after signing is refused", () => {
    workerAt("commit");
    userDecides("commit", "Approve");
    expect(check("commit").stdout).toMatch(/^APPROVED/);
    const file = approvalFile(approvalsDir(), key("commit"));
    const record = JSON.parse(fs.readFileSync(file, "utf8"));
    fs.writeFileSync(file, JSON.stringify({ ...record, decision: "rejected" }));
    expect(check("commit").stdout).toMatch(/^NOT APPROVED \(unsigned\)/);
  });

  it("a genuine signed merge record copied onto the commit stop is refused", () => {
    workerAt("commit");
    userDecides("merge", "Approve");
    const merge = fs.readFileSync(approvalFile(approvalsDir(), key("merge")), "utf8");
    fs.writeFileSync(approvalFile(approvalsDir(), key("commit")), merge);
    expect(check("commit").status).toBe(2);
    expect(check("commit").stdout).not.toMatch(/^APPROVED/);
  });

  it("a manager's own record never settles a stop that the user answers", () => {
    workerAt("commit");
    plantRecord("commit", { source: "manager" });
    const checked = check("commit");
    expect(checked.status).toBe(2);
    expect(checked.stdout).toContain("only the user's own recorded answer");
  });

  it("a marked escalation question arriving with answers filled in is refused at PreToolUse", () => {
    const question = escalationQuestion(escalate("commit").stdout);
    const pre = hook({
      session_id: MANAGER_SID,
      tool_name: "AskUserQuestion",
      tool_input: { questions: [{ question }], answers: { [question]: "Approve" } },
    });
    expect(pre?.permissionDecision).toBe("deny");
  });
});

describe("each worker's approvals_in_manager is recorded at launch (194)", () => {
  it("a worker launched with the setting off keeps asking in its own session, even after the setting turns on", () => {
    fs.writeFileSync(path.join(root, ".claude", "maestro.json"), JSON.stringify({ version: 3 }));
    addWorker(root, EPIC, "w-194", TASK, undefined, {
      runtime: "host",
      manager_approval: false,
      approvals_in_manager: false,
    });
    fs.writeFileSync(
      path.join(root, ".claude", "maestro.json"),
      JSON.stringify({ version: 3, approvals_in_manager: true })
    );
    workerAt("commit");
    expect(check("commit").status).toBe(4);
    expect(workerAsks("commit")).toBeNull();
  });

  it("a worker launched with the setting on keeps the manager's stops after the setting turns off, and is not overwritten", () => {
    addWorker(root, EPIC, "w-194", TASK, undefined, {
      runtime: "host",
      manager_approval: false,
      approvals_in_manager: true,
    });
    fs.writeFileSync(path.join(root, ".claude", "maestro.json"), JSON.stringify({ version: 3 }));
    addWorker(root, EPIC, "w-194", TASK, undefined, {
      runtime: "host",
      manager_approval: false,
      approvals_in_manager: false,
    });
    workerAt("commit");
    expect(check("commit").stdout).toMatch(/^NOT APPROVED \(missing\)/);
    expect(workerAsks("commit")?.permissionDecision).toBe("deny");
  });
});

describe("the worker-runtime slice writes approvals_in_manager for both runtimes (194)", () => {
  const slice = (s: Record<string, unknown>) =>
    mergeSlice({ version: 3 } as never, { sliceType: "worker-runtime", slice: s } as never);

  it("true is written for host and docker, false removes it, omitted keeps the stored value", () => {
    expect(slice({ worker_runtime: "host", approvals_in_manager: true }).approvals_in_manager).toBe(true);
    expect(slice({ worker_runtime: "docker", approvals_in_manager: true }).approvals_in_manager).toBe(true);
    const on = { version: 3, approvals_in_manager: true } as never;
    const off = mergeSlice(on, {
      sliceType: "worker-runtime",
      slice: { worker_runtime: "host", approvals_in_manager: false },
    } as never);
    expect("approvals_in_manager" in off).toBe(false);
    const kept = mergeSlice(on, { sliceType: "worker-runtime", slice: { worker_runtime: "host" } } as never);
    expect(kept.approvals_in_manager).toBe(true);
  });

  it("saving Host keeps approvals_in_manager", () => {
    const stored = { version: 3, worker_runtime: "docker", approvals_in_manager: true } as never;
    const host = mergeSlice(stored, {
      sliceType: "worker-runtime",
      slice: { worker_runtime: "host", approvals_in_manager: true },
    } as never);
    expect(host.approvals_in_manager).toBe(true);
    expect(host.worker_runtime).toBeUndefined();
  });

  it("a non-boolean is not written", () => {
    expect(slice({ worker_runtime: "host", approvals_in_manager: "yes" }).approvals_in_manager).toBeUndefined();
  });
});

// The signing key is created by the recording hook on first use; this keeps the forgery tests honest
// about where the key lives (the keys directory, never the approvals directory).
describe("the signing key stays out of the approvals directory (194)", () => {
  it("the recorded user answer verifies with the key in the keys directory, and the public half sits beside the records", () => {
    workerAt("commit");
    userDecides("commit", "Approve");
    expect(fs.existsSync(path.join(tmp, ".config", "maestro", "keys", "approval-signing.key"))).toBe(true);
    expect(fs.existsSync(path.join(approvalsDir(), "approval-key.pub"))).toBe(true);
    expect(ensureSigningKey(path.join(tmp, ".config", "maestro", "keys"), approvalsDir())).toBeDefined();
  });
});
