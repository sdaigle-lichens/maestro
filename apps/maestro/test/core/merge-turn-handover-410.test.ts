// Task 410: giving a Docker worker the merge turn also records its commit approval for the branch tip, on the host,
// so the worker needs no request before it merges the handed default-branch commit. Runs the shipped epic CLI and the
// approval guard as processes against a real repository with a real task worktree, and runs the merges it allows.
// Nothing is mocked.
//
// Test data note: the git command fixtures are built from pieces (`cmd(...)` joins the parts at test time), as
// guard-design testing rule 2 says. The pieces are test data, never a command this file runs itself; every git
// command this file runs is spelled out in full.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

import { mergeTurnSteps } from "../../src/core/merge-turn-gate.js";
import {
  approvalFile,
  approvalRecordsFolder,
  projectKeyFor,
  readApproval,
  userAnswersFolder,
  writeApproval,
  type ApprovalKey,
} from "../../src/core/manager-approval.js";
import { launchRecordFile, launchesDir } from "../../src/core/merge-trust.js";
import { EXCLUDED_IDS } from "../../src/core/protected-plugin.js";
import { sessionPathsFor } from "../../src/core/session-paths.js";
import { pinnedEnv } from "../helpers/env.js";
import { runScript } from "../helpers/run-script.js";

const repoRoot = path.resolve(__dirname, "../../../..");
const scripts = path.join(repoRoot, "plugins/maestro/scripts");
const GATE = path.join(scripts, "maestro-human-review-gate.js");
const GUARD = path.join(scripts, "maestro-approval-guard.js");
const CLI = path.join(scripts, "maestro-epic.cjs");

const TASK = "410-foo.md";
const EPIC = "e410";
const BRANCH = "task-410";
const MANAGER = "maestro-mgr-410";
const MANAGER_SID = "mgr-410";
const WORKER_SID = "worker-410";
const OTHER_SID = "other-410";
const WORKER = "w410-docker";
const MANAGER_ENV: NodeJS.ProcessEnv = { CLAUDE_CODE_SESSION_ID: MANAGER_SID };
const DOCKER: NodeJS.ProcessEnv = { MAESTRO_WORKER_RUNTIME: "docker" };
/** The one request a worker sends when no record came with its turn. */
const REQUEST = 'approval-request --task "410-foo.md" --stop "commit" --commit <sha>';

/** Joins command parts into one command line (test data for the guard checks). */
const cmd = (...parts: string[]) => parts.join(" ");

let tmp: string;
let root: string;
let wt: string;
let approvals: string;
/** The default branch's commit the manager hands over. */
let handed: string;

const env = (extra: NodeJS.ProcessEnv = {}) =>
  pinnedEnv(tmp, { MAESTRO_APPROVALS_DIR: approvals, CLAUDE_PROJECT_DIR: root, ...extra });

function git(cwd: string, ...args: string[]): string {
  const r = spawnSync("git", args, { cwd, encoding: "utf8", env: env() });
  if (r.status !== 0) throw new Error(`git ${args.join(" ")}: ${r.stdout}${r.stderr}`);
  return r.stdout.trim();
}
const head = (cwd: string) => git(cwd, "rev-parse", "HEAD");

function commitFile(cwd: string, rel: string, text: string): string {
  fs.writeFileSync(path.join(cwd, rel), text);
  git(cwd, "add", "--", rel);
  git(cwd, "commit", "-q", "-m", `change ${rel}`);
  return head(cwd);
}

const stateFile = () => path.join(root, ".claude", "epics", EPIC, "state.json");
const readState = (): Record<string, unknown> => JSON.parse(fs.readFileSync(stateFile(), "utf8"));
function writeState(patch: Record<string, unknown>) {
  fs.writeFileSync(stateFile(), JSON.stringify({ ...readState(), ...patch }));
}
/** The epic's one worker on the task: a Docker worker that the manager judges, unless `patch` says otherwise. */
function setWorker(patch: Record<string, unknown> = {}) {
  writeState({
    workers: [
      { name: WORKER, task: TASK, runtime: "docker", manager_approval: true, approvals_in_manager: true, ...patch },
    ],
  });
}
function setConfig(cfg: unknown) {
  fs.writeFileSync(path.join(root, ".claude", "maestro.json"), JSON.stringify(cfg));
}

function writeSession(sid: string, state: object) {
  const p = sessionPathsFor(path.join(root, ".claude"), sid)!;
  fs.mkdirSync(p.dir, { recursive: true });
  fs.writeFileSync(p.state, JSON.stringify(state));
  return p;
}

const key = (): ApprovalKey => ({ project: projectKeyFor(root), epic: EPIC, task: TASK, stop: "commit" });
/** A manager's own record for the stop (`source: manager`), written the way the CLI writes it. */
function seed(decision: "approved" | "rejected", commit: string) {
  return writeApproval(approvals, { ...key(), commit, decision, source: "manager", suite: "green" });
}
/** Every file under the approvals folder with its text: unchanged means nothing was written. */
function snapshot(): string {
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(p);
      else out.push(`${p}\n${fs.readFileSync(p, "utf8")}`);
    }
  };
  if (fs.existsSync(approvals)) walk(approvals);
  return out.join("\n--\n");
}

/** The guard's answer for one call as the session `sid`: null when it is allowed. */
function decide(toolName: string, toolInput: unknown, extra: NodeJS.ProcessEnv = DOCKER, sid = WORKER_SID) {
  const res = runScript([GUARD], {
    input: JSON.stringify({ cwd: root, session_id: sid, tool_name: toolName, tool_input: toolInput }),
    encoding: "utf8",
    env: env(extra),
  });
  expect(res.status, res.stderr).toBe(0);
  if (!res.stdout.trim()) return null;
  const out = JSON.parse(res.stdout).hookSpecificOutput as {
    permissionDecision: string;
    permissionDecisionReason: string;
  };
  return { decision: out.permissionDecision, reason: out.permissionDecisionReason };
}
const bash = (command: string, extra?: NodeJS.ProcessEnv, sid?: string) => decide("Bash", { command }, extra, sid);
const theMerge = () => cmd("git", "-C", wt, "merge", handed);

function expectMergeStop(out: ReturnType<typeof decide>) {
  expect(out?.decision).toBe("deny");
  expect(out?.reason).toContain('"merge" stop');
  expect(out?.reason).not.toContain('"commit" stop');
}
function expectCommitStop(out: ReturnType<typeof decide>) {
  expect(out?.decision).toBe("deny");
  expect(out?.reason).toContain('"commit" stop');
  expect(out?.reason).not.toContain('"merge" stop');
}

const cli = (args: string[], extra: NodeJS.ProcessEnv = {}) =>
  runScript([CLI, ...args], { cwd: root, encoding: "utf8", env: env(extra) });
/** `approve --merge-turn`, the pinned command the manager runs from its own session. */
const approveTurn = (extra: NodeJS.ProcessEnv = MANAGER_ENV) =>
  cli(["approve", "--merge-turn", TASK, "--base", handed], extra);
const plainTurn = (extra: NodeJS.ProcessEnv = MANAGER_ENV) => cli(["merge-turn", TASK, "--base", handed], extra);

/** The turn was given and the hand-over said the worker requests the commit approval as before. */
function expectNotWritten(res: ReturnType<typeof cli>, reason: string) {
  expect(res.status, res.stderr).toBe(0);
  expect(res.stdout).toContain(`no commit approval was recorded with the turn: ${reason}.`);
  expect(res.stdout).toContain(`The worker requests the commit approval as before (${REQUEST}): judge it as usual.`);
  expect(readState().merge_turn).toMatchObject({ task: TASK, base: handed });
}

/** The user approves `stop` at `commit` through the manager session: escalate, ask, record the answer. */
function userApproves(stop: "commit" | "merge", commit: string) {
  const at = ["--task", TASK, "--stop", stop, "--commit", commit];
  const esc = cli(["approval-escalate", ...at, "--reason", "user-approval"]);
  expect(esc.status, esc.stderr).toBe(0);
  const question = /^\s*(\[approval-escalation:[^\n]*)$/m.exec(esc.stdout)![1]!.trim();
  runScript([GATE], {
    input: JSON.stringify({
      cwd: root,
      session_id: MANAGER_SID,
      hook_event_name: "PostToolUse",
      tool_name: "AskUserQuestion",
      tool_input: { questions: [{ question }] },
      tool_response: { answers: { [question]: "Approve" } },
    }),
    encoding: "utf8",
    env: env(),
  });
  expect(cli(["approval-check", ...at]).stdout).toMatch(/^APPROVED/);
}

/** The base commit is approved by the manager, and the Docker worker's branch is at it. Returns that commit. */
function approvedAtBase(): string {
  setWorker();
  const approved = head(wt);
  seed("approved", approved);
  return approved;
}

function makeProject(name = "proj") {
  root = path.join(tmp, name);
  wt = path.join(tmp, `${name}-${BRANCH}`);
  approvals = path.join(tmp, "approvals");
  fs.mkdirSync(root, { recursive: true });
  git(root, "init", "-q", "-b", "main");
  fs.writeFileSync(path.join(root, ".gitignore"), ".claude/\n");
  git(root, "add", ".gitignore");
  commitFile(root, "app.txt", "one\n");
  git(root, "worktree", "add", "-q", "-b", BRANCH, wt, "main");
  commitFile(wt, "work.txt", "work\n");
  handed = commitFile(root, "main.txt", "from main\n");

  const tasks = path.join(root, ".claude", "maestro-tasks");
  fs.mkdirSync(tasks, { recursive: true });
  setConfig({ version: 3, manager_approval: true, approvals_in_manager: true });
  fs.writeFileSync(path.join(tasks, "status.json"), JSON.stringify({ [TASK]: { status: "ready", epic: EPIC } }));
  fs.mkdirSync(path.dirname(stateFile()), { recursive: true });
  fs.writeFileSync(
    stateFile(),
    JSON.stringify({ created_at: "2026-01-01T00:00:00.000Z", manager: { name: MANAGER }, workers: [], log: [] })
  );
  const mgr = writeSession(MANAGER_SID, { session_name: MANAGER, session_name_role: "manager" });
  fs.writeFileSync(path.join(mgr.dir, "heartbeat"), "");
  writeSession(WORKER_SID, {
    active_task: TASK,
    workflow: "Feature",
    plan: { steps: [{ label: "commit", status: "pending" }] },
  });
}

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-410-")));
  makeProject();
});
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

describe("the merge turn hand-over writes the Docker worker's commit approval (410)", () => {
  it("writes the record for the tip when it is the one commit on top of the approved commit, and the gate then accepts the handed merge", () => {
    const approved = approvedAtBase();
    const tip = commitFile(wt, "work2.txt", "more\n");
    const res = approveTurn();
    expect(res.status, res.stderr).toBe(0);
    expect(res.stdout).toContain(
      `commit approval recorded for ${TASK} at its branch tip ${tip}, following the commit approval at ${approved}`
    );
    expect(res.stdout).toContain("The worker sends no commit approval request before it merges.");
    expect(readApproval(approvals, key())).toMatchObject({
      decision: "approved",
      source: "manager",
      commit: tip,
      suite: "green",
    });
    expect(readApproval(approvals, key())?.note).toContain("merge turn hand-over");
    expect(readState().merge_turn).toMatchObject({ task: TASK, base: handed });
    expect(bash(theMerge(), DOCKER)).toBeNull();
    git(wt, "merge", "--no-edit", handed);
    expect(git(wt, "rev-parse", "HEAD^2")).toBe(handed);
  }, 60_000);

  it("writes nothing when the tip is the approved commit: covered, and a repeat call after a write is covered too", () => {
    const approved = approvedAtBase();
    const before = snapshot();
    const res = approveTurn();
    expect(res.status, res.stderr).toBe(0);
    expect(res.stdout).toContain(
      `the commit approval at ${approved} already covers ${TASK}'s branch tip; nothing new was recorded.`
    );
    expect(snapshot()).toBe(before);

    const tip = commitFile(wt, "work2.txt", "more\n");
    expect(approveTurn().status).toBe(0);
    const afterWrite = snapshot();
    expect(readApproval(approvals, key())?.commit).toBe(tip);
    const again = approveTurn();
    expect(again.stdout).toContain(`the commit approval at ${tip} already covers`);
    expect(snapshot()).toBe(afterWrite);
  }, 60_000);

  it("the plain merge-turn never writes, names the pinned approve form, and the gate still refuses the handed merge", () => {
    approvedAtBase();
    commitFile(wt, "work2.txt", "more\n");
    const before = snapshot();
    const res = plainTurn();
    expect(res.status, res.stderr).toBe(0);
    expect(res.stdout).toContain("merge-turn records no approval");
    expect(res.stdout).toContain("approve");
    expect(snapshot()).toBe(before);
    expectCommitStop(bash(theMerge(), DOCKER));
  }, 60_000);

  it("a merge turn with no approval record still does not let the handed merge through the gate", () => {
    setWorker();
    const res = approveTurn();
    expectNotWritten(res, "there is no earlier commit approval for this task");
    expect(snapshot()).toBe("");
    expectCommitStop(bash(theMerge(), DOCKER));
  }, 60_000);
});

describe("no record is written, and the turn is still given with today's request named (410)", () => {
  it("a host worker: its approvals stay the user's, nothing is written", () => {
    setWorker({ runtime: "host" });
    const approved = head(wt);
    seed("approved", approved);
    commitFile(wt, "work2.txt", "more\n");
    const before = snapshot();
    const res = approveTurn();
    expect(res.status, res.stderr).toBe(0);
    expect(res.stdout).toContain("Its commit and merge approvals stay the user's");
    expect(readState().merge_turn).toMatchObject({ task: TASK });
    expect(snapshot()).toBe(before);
  }, 60_000);

  it("a route where the user answers the worker's stops: not written", () => {
    approvedAtBase();
    setWorker({ manager_approval: false, approvals_in_manager: true });
    commitFile(wt, "work2.txt", "more\n");
    const before = snapshot();
    expectNotWritten(approveTurn(), "the worker's approval route does not let the manager judge its stops");
    expect(snapshot()).toBe(before);
  }, 60_000);

  it("a rejection as the last commit-stop record: not written", () => {
    setWorker();
    seed("rejected", head(wt));
    commitFile(wt, "work2.txt", "more\n");
    const before = snapshot();
    expectNotWritten(approveTurn(), "the last commit-stop record is a rejection");
    expect(snapshot()).toBe(before);
  }, 60_000);

  it("a pending escalation of the commit stop: not written", () => {
    setWorker();
    const approved = head(wt);
    const esc = cli([
      "approval-escalate",
      "--task",
      TASK,
      "--stop",
      "commit",
      "--commit",
      approved,
      "--reason",
      "user-approval",
    ]);
    expect(esc.status, esc.stderr).toBe(0);
    seed("approved", approved);
    commitFile(wt, "work2.txt", "more\n");
    const before = snapshot();
    expectNotWritten(approveTurn(), "an escalation of the commit stop awaits the user's answer");
    expect(snapshot()).toBe(before);
  }, 60_000);

  it("a tip two commits past the approved commit: not written", () => {
    const approved = approvedAtBase();
    commitFile(wt, "work2.txt", "more\n");
    commitFile(wt, "work3.txt", "more again\n");
    const before = snapshot();
    expectNotWritten(
      approveTurn(),
      `the tip of ${BRANCH} (${head(wt)}) is more than one commit past the approved ${approved}, or not on top of it`
    );
    expect(snapshot()).toBe(before);
  }, 60_000);

  it("a tip that is a merge commit: not written", () => {
    const approved = approvedAtBase();
    git(wt, "merge", "--no-edit", handed);
    const before = snapshot();
    expectNotWritten(
      approveTurn(),
      `the tip of ${BRANCH} (${head(wt)}) is a merge commit, not a single commit on top of the approved ${approved}`
    );
    expect(snapshot()).toBe(before);
  }, 60_000);

  it("no earlier commit approval for the task: not written", () => {
    setWorker();
    commitFile(wt, "work2.txt", "more\n");
    expectNotWritten(approveTurn(), "there is no earlier commit approval for this task");
    expect(snapshot()).toBe("");
  }, 60_000);

  it("the approved commit no longer exists in the repository: not written", () => {
    setWorker();
    seed("approved", "0".repeat(40));
    commitFile(wt, "work2.txt", "more\n");
    expectNotWritten(approveTurn(), `the approved commit ${"0".repeat(40)} could not be read`);
  }, 60_000);

  it("the user already answered the commit stop at the tip: not written", () => {
    setWorker();
    const approved = head(wt);
    const tip = commitFile(wt, "work2.txt", "more\n");
    userApproves("commit", tip);
    seed("approved", approved);
    expectNotWritten(approveTurn(), `the user already answered the commit stop at ${tip}`);
  }, 60_000);

  it("a kept user answer that cannot be read: not written, the turn still given", () => {
    setWorker();
    const approved = head(wt);
    const tip = commitFile(wt, "work2.txt", "more\n");
    userApproves("commit", tip);
    seed("approved", approved);
    const folder = userAnswersFolder(approvals, key());
    fs.rmSync(folder, { recursive: true, force: true });
    fs.writeFileSync(folder, "not a folder");
    const res = approveTurn();
    expect(res.status, res.stderr).toBe(0);
    expect(res.stdout).toContain("no commit approval was recorded with the turn: a fact could not be read (");
    expect(res.stdout).toContain(`The worker requests the commit approval as before (${REQUEST}): judge it as usual.`);
    expect(readState().merge_turn).toMatchObject({ task: TASK, base: handed });
  }, 60_000);

  it("an unreadable last commit-stop record: not written", () => {
    setWorker();
    const legacy = approvalFile(approvals, key());
    fs.mkdirSync(path.dirname(legacy), { recursive: true });
    fs.writeFileSync(legacy, "{not json");
    commitFile(wt, "work2.txt", "more\n");
    expectNotWritten(approveTurn(), "the last commit-stop record could not be read");
  }, 60_000);

  it("an unreadable launch record: whether the worker is a Docker worker could not be read, nothing written", () => {
    approvedAtBase();
    const launch = launchRecordFile(launchesDir(tmp, {}), projectKeyFor(root), TASK);
    fs.mkdirSync(launch, { recursive: true });
    commitFile(wt, "work2.txt", "more\n");
    const before = snapshot();
    expectNotWritten(approveTurn(), "whether the task's worker is a Docker worker could not be read");
    expect(snapshot()).toBe(before);
  }, 60_000);

  it("a caller that is a session with another stored name: not written, turn still given", () => {
    approvedAtBase();
    writeSession(OTHER_SID, { session_name: "maestro-other-410", session_name_role: "manager" });
    commitFile(wt, "work2.txt", "more\n");
    const before = snapshot();
    expectNotWritten(
      approveTurn({ CLAUDE_CODE_SESSION_ID: OTHER_SID }),
      "this session is not the epic's recorded manager"
    );
    expect(snapshot()).toBe(before);
  }, 60_000);

  it("a caller session with no stored name (the worker's own session): not written, turn still given", () => {
    approvedAtBase();
    commitFile(wt, "work2.txt", "more\n");
    const before = snapshot();
    expectNotWritten(
      approveTurn({ CLAUDE_CODE_SESSION_ID: WORKER_SID }),
      "this session is not the epic's recorded manager"
    );
    expect(snapshot()).toBe(before);
  }, 60_000);
});

describe("a worker container and a non-manager caller cause no write (410)", () => {
  it("approve --merge-turn from a worker container is refused outright, nothing written", () => {
    approvedAtBase();
    commitFile(wt, "work2.txt", "more\n");
    const before = snapshot();
    const res = approveTurn({ ...MANAGER_ENV, ...DOCKER });
    expect(res.status).toBe(1);
    expect(res.stdout + res.stderr).toContain("never from a worker container");
    expect(readState().merge_turn).toBeUndefined();
    expect(snapshot()).toBe(before);
  }, 60_000);

  it("the approval guard lets the manager's pinned approve --merge-turn line through, and refuses it from a worker", () => {
    approvedAtBase();
    commitFile(wt, "work2.txt", "more\n");
    const line = `node .claude/scripts/maestro-epic.cjs approve --merge-turn ${TASK} --base ${handed}`;
    expect(bash(line, {}, MANAGER_SID)).toBeNull();
    expect(bash(line, DOCKER, WORKER_SID)?.decision).toBe("deny");
  }, 60_000);

  it("approve --merge-turn is a pinned sandbox-excluded command and merge-turn is not", () => {
    expect(EXCLUDED_IDS).toContain("approve");
    expect(EXCLUDED_IDS).not.toContain("merge-turn");
  });
});

describe("a branch touching skills, plugin files or rules, and a conflict (410)", () => {
  it("writes the record when the branch touches skills, plugin files or rules, and the merge stop is unchanged", () => {
    approvedAtBase();
    fs.mkdirSync(path.join(wt, "plugins/maestro/skills/x"), { recursive: true });
    fs.writeFileSync(path.join(wt, "plugins/maestro/skills/x/SKILL.md"), "x\n");
    git(wt, "add", "--", "plugins/maestro/skills/x/SKILL.md");
    fs.mkdirSync(path.join(wt, ".claude/rules"), { recursive: true });
    fs.writeFileSync(path.join(wt, ".claude/rules/x.md"), "x\n");
    git(wt, "add", "-f", "--", ".claude/rules/x.md");
    git(wt, "commit", "-q", "-m", "skills, plugin and rules");
    const tip = head(wt);
    const res = approveTurn();
    expect(res.status, res.stderr).toBe(0);
    expect(res.stdout).toContain(`commit approval recorded for ${TASK} at its branch tip ${tip}`);
    expect(readApproval(approvals, key())?.commit).toBe(tip);
    expect(bash(theMerge(), DOCKER)).toBeNull();
    expectMergeStop(bash(cmd("git", "-C", root, "merge", BRANCH), DOCKER));
  }, 60_000);

  it("after a conflict, git commit passes under the same record, and git merge --continue is still a merge stop", () => {
    approvedAtBase();
    const tip = commitFile(wt, "app.txt", "task side\n");
    handed = commitFile(root, "app.txt", "main side\n");
    const res = approveTurn();
    expect(res.stdout).toContain(`commit approval recorded for ${TASK} at its branch tip ${tip}`);
    expect(bash(cmd("git", "-C", wt, "merge", handed), DOCKER)).toBeNull();
    const conflict = spawnSync("git", ["-C", wt, "merge", "--no-edit", handed], { encoding: "utf8", env: env() });
    expect(conflict.status).not.toBe(0);
    expectMergeStop(bash(cmd("git", "-C", wt, "merge", "--continue"), DOCKER));
    fs.writeFileSync(path.join(wt, "app.txt"), "resolved\n");
    git(wt, "add", "--", "app.txt");
    expect(bash(cmd("git", "-C", wt, "commit", "-m", "resolved"), DOCKER)).toBeNull();
    git(wt, "commit", "-q", "-m", "resolved");
    expect(git(wt, "rev-parse", "HEAD^2")).toBe(handed);
  }, 60_000);

  it("a version-only commit after the handed merge is refused under the turn's approval and passes under a new commit record for the merge commit (452)", () => {
    approvedAtBase();
    commitFile(wt, "work2.txt", "more\n");
    expect(approveTurn().status).toBe(0);
    expect(bash(theMerge(), DOCKER)).toBeNull();
    git(wt, "merge", "--no-edit", handed);
    const mergeCommit = head(wt);
    fs.writeFileSync(path.join(wt, "version.txt"), "1.0.1\n");
    git(wt, "add", "--", "version.txt");
    const versionCommit = cmd("git", "-C", wt, "commit", "-m", "bump version");
    expectCommitStop(bash(versionCommit, DOCKER));
    seed("approved", mergeCommit);
    expect(bash(versionCommit, DOCKER)).toBeNull();
  }, 60_000);

  it("a failed write leaves the turn given, says so and names the request", () => {
    approvedAtBase();
    commitFile(wt, "work2.txt", "more\n");
    const folder = approvalRecordsFolder(approvals, key());
    fs.chmodSync(folder, 0o555);
    try {
      const res = approveTurn();
      expect(res.status, res.stderr).toBe(0);
      expect(res.stdout).toContain("the turn is given, but its commit approval could NOT be recorded:");
      expect(res.stdout).toContain(
        `The worker requests the commit approval as before (${REQUEST}): judge it as usual.`
      );
      expect(readState().merge_turn).toMatchObject({ task: TASK, base: handed });
    } finally {
      fs.chmodSync(folder, 0o755);
    }
  }, 60_000);
});

describe("the steps typed to a Docker worker, and the texts that state them (410)", () => {
  it("a Docker worker's steps run the approval check first and request only when it fails; a host worker keeps its order", () => {
    const docker = mergeTurnSteps(TASK, wt, handed);
    expect(docker).toContain("approval-check");
    expect(docker).toContain("only when it fails");
    expect(docker).not.toContain("(1) get the commit approval");
    expect(docker.indexOf("approval-check")).toBeLessThan(docker.indexOf("only when it fails"));
    expect(docker.indexOf("only when it fails")).toBeLessThan(docker.indexOf("merge the handed commit"));

    const host = mergeTurnSteps(TASK, wt, handed, true);
    expect(host).toContain("(1) get the commit approval for your branch's current commit");
  });

  it("452: the version-only step sits before tested for a Docker worker, and before advance-branch for a host worker", () => {
    const docker = mergeTurnSteps(TASK, wt, handed);
    const host = mergeTurnSteps(TASK, wt, handed, true);
    const VERSION = "add one commit with only the version change";
    const DOCKER_VERSION = "otherwise in one extra commit holding only those changes";
    const dv = docker.indexOf(DOCKER_VERSION);
    expect(dv).toBeGreaterThan(docker.indexOf("merge the handed commit"));
    expect(dv).toBeLessThan(docker.indexOf("(4) run the project's full suite"));
    expect(docker).toContain("read it from the handed commit, never from this checkout's view of the default branch");
    const ask = docker.indexOf("approval-request");
    expect(ask).toBeGreaterThan(dv);
    expect(ask).toBeLessThan(docker.indexOf("(4) run the project's full suite"));

    const hv = host.indexOf(VERSION);
    expect(host.indexOf("(3) merge the handed commit")).toBeLessThan(host.indexOf("(4) on the still-detached HEAD"));
    expect(hv).toBeGreaterThan(host.indexOf("(4) on the still-detached HEAD"));
    expect(hv).toBeLessThan(host.indexOf("(5) move your branch to that last commit"));
    expect(hv).toBeLessThan(host.indexOf("(6) run the project's full suite"));
  });

  it("the land-the-task Docker reference and the manager's Docker reference give the approval check first", () => {
    const land = fs.readFileSync(
      path.join(repoRoot, "plugins/maestro/skills/land-the-task/references/containerized-worker.md"),
      "utf8"
    );
    const manager = fs.readFileSync(
      path.join(repoRoot, "plugins/maestro/skills/maestro-manager/references/containerized-worker.md"),
      "utf8"
    );
    expect(land).toMatch(/approval check[\s\S]*only when it fails/i);
    expect(manager).toMatch(/approval check[\s\S]*only when it fails/i);
  });
});
