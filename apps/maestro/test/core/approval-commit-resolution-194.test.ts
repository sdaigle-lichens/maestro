// `194`: when a stop's commit cannot be resolved, the gate and approval-check say so (`no-commit`)
// and never claim that no answer was recorded or that a recorded answer is for another commit. Also
// the commit a stop is about in a worktree whose HEAD is detached, and the host outside any git repo.
// Real plugin scripts, a real git checkout, real signed user records.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

import { sessionPathsFor } from "../../src/core/session-paths.js";
import { projectKeyFor, readApproval, stopCommitFor } from "../../src/core/manager-approval.js";
import { pinnedEnv } from "../helpers/env.js";
import { hookProofEnv } from "../helpers/hook-proof.js";
import { runScript } from "../helpers/run-script.js";

const scripts = path.resolve(__dirname, "../../../../plugins/maestro/scripts");
const GATE = path.join(scripts, "maestro-human-review-gate.js");
const CLI = path.join(scripts, "maestro-epic.cjs");

const TASK = "194-foo.md";
const EPIC = "e194";
const MANAGER = "maestro-mgr-cr194";
const MANAGER_SID = "mgr-cr194";
const WORKER_SID = "worker-cr194";

type Stop = "human review" | "commit" | "merge";
const STOPS: Stop[] = ["human review", "commit", "merge"];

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

/** git in `dir` (default the project); returns trimmed stdout, or "" on failure. */
const git = (dir: string, ...args: string[]) =>
  spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-C", dir, ...args], {
    encoding: "utf8",
    env: env(),
  }).stdout.trim();

function writeSession(sid: string, state: object) {
  const p = sessionPathsFor(path.join(root, ".claude"), sid)!;
  fs.mkdirSync(p.dir, { recursive: true });
  fs.writeFileSync(p.state, JSON.stringify(state));
  return p;
}

function managerSession() {
  const p = writeSession(MANAGER_SID, { session_name: MANAGER, session_name_role: "manager" });
  fs.writeFileSync(path.join(p.dir, "heartbeat"), "");
}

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

const check = (stop: Stop, runtime?: "docker", sha?: string) =>
  cli(["approval-check", "--task", TASK, "--stop", stop, ...(sha ? ["--commit", sha] : [])], runtime);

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

/** The worker's own AskUserQuestion at `stop`: the gate's decision (null when allowed). */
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

/** Escalate `stop` at `sha`, the user answers in the manager session; the record is signed by the hook. */
function userAnswers(stop: Stop, sha: string, answer = "Approve") {
  const esc = cli(["approval-escalate", "--task", TASK, "--stop", stop, "--commit", sha, "--reason", "user-approval"]);
  expect(esc.status).toBe(0);
  const question = /^\s*(\[approval-escalation:[^\n]*)$/m.exec(esc.stdout)?.[1].trim();
  expect(question).toBeTruthy();
  hook({
    session_id: MANAGER_SID,
    tool_name: "AskUserQuestion",
    tool_input: { questions: [{ question: question!, options: [{ label: "Approve" }, { label: "Reject" }] }] },
  });
  runScript([GATE], {
    input: JSON.stringify({
      cwd: root,
      session_id: MANAGER_SID,
      hook_event_name: "PostToolUse",
      tool_name: "AskUserQuestion",
      tool_input: { questions: [{ question }] },
      tool_response: { answers: { [question!]: answer } },
    }),
    encoding: "utf8",
    env: env(),
  });
}

/** The git reader stopCommitFor needs: trimmed output, or null on failure. */
const gitRead = (cwd: string, args: string[]) => {
  const r = spawnSync("git", ["-C", cwd, ...args], { encoding: "utf8", env: env() });
  return r.status === 0 ? r.stdout.trim() : null;
};

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-194-cr-")));
  root = path.join(tmp, "proj");
  fs.mkdirSync(root, { recursive: true });
  spawnSync("git", ["init", "-q", "-b", "main", root], { env: env() });
  fs.writeFileSync(path.join(root, "README.md"), "# proj\n");
  git(root, "add", "README.md");
  git(root, "commit", "-q", "-m", "init");
  commit = git(root, "rev-parse", "HEAD");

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
  managerSession();
});

afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.rmSync(`${root}-task-194`, { recursive: true, force: true });
});

describe("a containerized worker with no task worktree (194)", () => {
  it.each(STOPS)(
    "the %s stop: the record is for another commit's gate, so the gate says the commit cannot be resolved",
    (stop) => {
      // The user answered this stop at HEAD on the host, so a signed record for HEAD exists.
      workerAt(stop);
      userAnswers(stop, commit);
      expect(
        readApproval(approvalsDir(), { project: projectKeyFor(root), epic: EPIC, task: TASK, stop })
      ).toMatchObject({
        source: "user",
        commit,
      });

      const held = workerAsks(stop, "docker");
      expect(held?.permissionDecision).toBe("deny");
      expect(held?.permissionDecisionReason).toContain("cannot be resolved");
      expect(held?.permissionDecisionReason).toContain("no task worktree");
      expect(held?.permissionDecisionReason).not.toContain("No recorded user answer");
      expect(held?.permissionDecisionReason).not.toContain("(no commit given)");
      expect(held?.permissionDecisionReason).not.toMatch(/approves commit .*, not /);
    }
  );

  it("approval-check without --commit says no-commit and names the cause, exit 2", () => {
    workerAt("commit");
    userAnswers("commit", commit);
    const r = check("commit", "docker");
    expect(r.status).toBe(2);
    expect(r.stdout).toMatch(/^NOT APPROVED \(no-commit\)/);
    expect(r.stdout).toContain("cannot be resolved");
    expect(r.stdout).not.toContain("No recorded user answer");
  });

  it("approval-check with --commit <sha> approves on the recorded answer, so the worker has a way forward", () => {
    workerAt("commit");
    userAnswers("commit", commit);
    const r = check("commit", "docker", commit);
    expect(r.status).toBe(0);
    expect(r.stdout).toMatch(/^APPROVED/);
  });

  it("with nothing recorded, the stop stays missing rather than no-commit", () => {
    workerAt("commit");
    const r = check("commit", "docker");
    expect(r.status).toBe(2);
    expect(r.stdout).toMatch(/^NOT APPROVED \(missing\)/);
  });

  it("approval-request without --commit fails with the cause and tells the worker to pass --commit", () => {
    const r = cli(["approval-request", "--task", TASK, "--stop", "commit"], "docker");
    expect(r.status).not.toBe(0);
    expect(r.stdout).not.toContain("FALLBACK");
    expect(`${r.stdout}${r.stderr}`).toContain("there is no task worktree");
    expect(`${r.stdout}${r.stderr}`).toContain("pass --commit <sha>");
  });
});

describe("a host worker outside any git repository (194)", () => {
  it.each(STOPS)("the %s stop: a recorded answer gives no-commit, not a claim of no answer", (stop) => {
    workerAt(stop);
    userAnswers(stop, commit);
    // Leave the directory with no git repository at all.
    fs.rmSync(path.join(root, ".git"), { recursive: true, force: true });
    expect(git(root, "rev-parse", "HEAD")).toBe("");

    const held = workerAsks(stop);
    expect(held?.permissionDecision).toBe("deny");
    expect(held?.permissionDecisionReason).toContain("cannot be resolved");
    expect(held?.permissionDecisionReason).toContain("git could not read a commit");
    expect(held?.permissionDecisionReason).not.toContain("No recorded user answer");
  });

  it("approval-check without --commit says no-commit, and with --commit approves", () => {
    workerAt("merge");
    userAnswers("merge", commit);
    fs.rmSync(path.join(root, ".git"), { recursive: true, force: true });
    expect(check("merge").stdout).toMatch(/^NOT APPROVED \(no-commit\)/);
    expect(check("merge", undefined, commit).status).toBe(0);
  });

  it("with nothing recorded and no git, the stop stays missing", () => {
    workerAt("commit");
    fs.rmSync(path.join(root, ".git"), { recursive: true, force: true });
    expect(check("commit").stdout).toMatch(/^NOT APPROVED \(missing\)/);
  });
});

describe("a task worktree with a detached HEAD (194)", () => {
  let branchTip: string;
  let detached: string;

  beforeEach(() => {
    // The task branch gets a second commit, then the worktree's HEAD is detached back at the first.
    const wt = `${root}-task-194`;
    git(root, "worktree", "add", "-q", "-b", "task-194", wt);
    fs.writeFileSync(path.join(wt, "work.txt"), "work\n");
    git(wt, "add", "work.txt");
    git(wt, "commit", "-q", "-m", "work");
    branchTip = git(wt, "rev-parse", "HEAD");
    git(wt, "checkout", "-q", "--detach", commit);
    detached = git(wt, "rev-parse", "HEAD");
  });

  it("merge is about the task branch's tip, while human review and commit are about the worktree HEAD", () => {
    expect(detached).toBe(commit);
    expect(branchTip).not.toBe(commit);
    expect(stopCommitFor(root, TASK, false, gitRead, "merge")).toBe(branchTip);
    expect(stopCommitFor(root, TASK, false, gitRead, "commit")).toBe(detached);
    expect(stopCommitFor(root, TASK, false, gitRead, "human review")).toBe(detached);
  });

  it("an approval for the merge at the branch tip is what approval-check resolves without --commit", () => {
    workerAt("merge");
    userAnswers("merge", branchTip);
    const r = check("merge");
    expect(r.status).toBe(0);
    expect(r.stdout).toMatch(/^APPROVED/);
  });

  it("an approval for the merge at the detached HEAD does not approve the merge", () => {
    workerAt("merge");
    userAnswers("merge", detached);
    const r = check("merge");
    expect(r.status).toBe(2);
    expect(r.stdout).toMatch(/^NOT APPROVED \(wrong-commit\)/);
  });
});
