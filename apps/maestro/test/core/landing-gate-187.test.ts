// `187`: the landing gate. `git commit` and `git merge`, run by Bash or inside a Code Mode REPL snippet,
// are refused for a worker whose approval is settled by a record (approvals_in_manager with a live manager)
// until the record for that stop and commit exists: the lookup `maestro-epic.cjs approval-check` makes.
// Where the user approves in the conversation (no epic, or ask-here) there is no record, so nothing is
// refused. Runs the shipped guard and the epic CLI against a real git checkout.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

import { landingStops } from "../../src/core/approval-guard.js";
import { sessionPathsFor } from "../../src/core/session-paths.js";
import { pinnedEnv } from "../helpers/env.js";
import { runScript } from "../helpers/run-script.js";

const scripts = path.resolve(__dirname, "../../../../plugins/maestro/scripts");
const GUARD = path.join(scripts, "maestro-approval-guard.js");
const GATE = path.join(scripts, "maestro-human-review-gate.js");
const CLI = path.join(scripts, "maestro-epic.cjs");

const TASK = "187-foo.md";
const EPIC = "e187";
const MANAGER = "maestro-mgr-187abcd";
const MANAGER_SID = "mgr-187-land";
const WORKER_SID = "worker-187-land";

let tmp: string;
let root: string;
let commit: string;

const approvalsDir = () => path.join(tmp, "approvals");
const env = () => {
  const out = pinnedEnv(tmp, { MAESTRO_APPROVALS_DIR: approvalsDir() });
  out.CLAUDE_PROJECT_DIR = root;
  delete out.MAESTRO_WORKER_RUNTIME;
  return out;
};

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

function setup(config: object, withEpic = true) {
  fs.writeFileSync(path.join(root, ".claude", "maestro.json"), JSON.stringify({ version: 3, ...config }));
  const tasks = path.join(root, ".claude", "maestro-tasks");
  fs.writeFileSync(
    path.join(tasks, "status.json"),
    JSON.stringify({ [TASK]: withEpic ? { status: "ready", epic: EPIC } : { status: "ready" } })
  );
}

/** A guard decision for one tool call from `session`: "deny", "ask", or null when it is allowed. */
function decide(toolName: string, toolInput: Record<string, unknown>, session = WORKER_SID) {
  const res = runScript([GUARD], {
    input: JSON.stringify({ cwd: root, session_id: session, tool_name: toolName, tool_input: toolInput }),
    encoding: "utf8",
    env: env(),
  });
  expect(res.status).toBe(0);
  if (!res.stdout.trim()) return null;
  const out = JSON.parse(res.stdout).hookSpecificOutput as {
    permissionDecision: string;
    permissionDecisionReason: string;
  };
  return out;
}
const bash = (command: string) => decide("Bash", { command });
const repl = (code: string) => decide("REPL", { code });

const cli = (args: string[]) => runScript([CLI, ...args], { cwd: root, encoding: "utf8", env: env() });

/** The user approves `stop` through the manager session (escalate, ask, record the answer). */
function userApproves(stop: "commit" | "merge") {
  const esc = cli([
    "approval-escalate",
    "--task",
    TASK,
    "--stop",
    stop,
    "--commit",
    commit,
    "--reason",
    "user-approval",
  ]);
  expect(esc.status).toBe(0);
  const question = /^\s*(\[approval-escalation:[^\n]*)$/m.exec(esc.stdout)![1].trim();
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
  expect(cli(["approval-check", "--task", TASK, "--stop", stop, "--commit", commit]).stdout).toMatch(/^APPROVED/);
}

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-187-land-")));
  root = path.join(tmp, "proj");
  fs.mkdirSync(root, { recursive: true });
  spawnSync("git", ["init", "-q", "-b", "main", root], { env: env() });
  fs.writeFileSync(path.join(root, "README.md"), "# proj\n");
  git("add", "README.md");
  git("commit", "-q", "-m", "init");
  commit = git("rev-parse", "HEAD");

  fs.mkdirSync(path.join(root, ".claude", "maestro-tasks"), { recursive: true });
  const epicDir = path.join(root, ".claude", "epics", EPIC);
  fs.mkdirSync(epicDir, { recursive: true });
  fs.writeFileSync(
    path.join(epicDir, "state.json"),
    JSON.stringify({ created_at: "2026-01-01T00:00:00.000Z", manager: { name: MANAGER }, workers: [], log: [] })
  );
  const mgr = writeSession(MANAGER_SID, { session_name: MANAGER, session_name_role: "manager" });
  fs.writeFileSync(path.join(mgr.dir, "heartbeat"), "");
  writeSession(WORKER_SID, {
    active_task: TASK,
    workflow: "Feature",
    plan: { steps: [{ label: "commit", status: "pending" }] },
  });
  setup({ approvals_in_manager: true });
});

afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

describe("landingStops reads what the call would land", () => {
  const stops = (command: string) => landingStops("Bash", { command });
  it.each([
    ["git commit -m x", ["commit"]],
    ["git -C /p commit -m x", ["commit"]],
    ["git -c user.name=t -c user.email=t@x commit -m x", ["commit"]],
    ["git --no-pager merge task-1", ["merge"]],
    ["env FOO=1 git commit -m x", ["commit"]],
    ["sh -c 'git commit -m x'", ["commit"]],
    ['bash -c "git merge task-1"', ["merge"]],
    ["eval 'git commit -m x'", ["commit"]],
    ["git add -A && git commit -m x", ["commit"]],
    ["echo $(git commit -m x)", ["commit"]],
    ["xargs git commit -m x", ["commit"]],
  ])("%s", (command, expected) => {
    expect(stops(command).sort()).toEqual(expected);
  });

  it("a subcommand the shell fills in counts as both stops", () => {
    expect(stops('git "$sub" -m x').sort()).toEqual(["commit", "merge"]);
  });

  it.each([
    "git status",
    "git log --grep=commit",
    "git merge-base main task-1",
    "git commit --dry-run",
    "git merge --abort",
    "echo git commit",
    "git diff HEAD",
  ])("%s lands nothing", (command) => {
    expect(stops(command)).toEqual([]);
  });

  it("reads a git commit written inside a REPL snippet", () => {
    expect(landingStops("REPL", { code: "execSync('git commit -m x')" })).toEqual(["commit"]);
    expect(landingStops("REPL", { code: "execFileSync('git', ['merge', 'task-1'])" })).toEqual(["merge"]);
    expect(landingStops("REPL", { code: "execSync('git ' + 'commit -m x')" })).toEqual(["commit"]);
    expect(landingStops("REPL", { code: "execSync('git status')" })).toEqual([]);
  });
});

describe("a record-settled worker may not commit or merge before its approval record exists", () => {
  it("refuses git commit and git merge on Bash, and names the check", () => {
    for (const command of ["git commit -m x", "git -C . merge task-187", "sh -c 'git commit -m x'"]) {
      const out = bash(command);
      expect(out?.permissionDecision, command).toBe("deny");
      expect(out?.permissionDecisionReason).toContain("Maestro landing gate");
    }
  });

  it("refuses the same inside a REPL snippet", () => {
    for (const code of [
      "require('child_process').execSync('git commit -m x')",
      "require('child_process').execFileSync('git', ['merge', 'task-187'])",
      "require('child_process').execSync('git ' + 'commit -m x')",
    ]) {
      expect(repl(code)?.permissionDecision, code).toBe("deny");
    }
  });

  it("lets a commit through once its record exists, and still refuses the merge", () => {
    userApproves("commit");
    expect(bash("git commit -m x")).toBeNull();
    expect(repl("require('child_process').execSync('git commit -m x')")).toBeNull();
    expect(bash("git merge task-187")?.permissionDecision).toBe("deny");
    userApproves("merge");
    expect(bash("git merge task-187")).toBeNull();
  });

  it("does not touch git calls that land nothing", () => {
    for (const command of ["git status", "git log --oneline", "git merge-base main HEAD", "git merge --abort"]) {
      expect(bash(command), command).toBeNull();
    }
  });
});

describe("where no record settles the stop the gate stays out of the way", () => {
  it("allows a commit when the user approves in the conversation (ask-here)", () => {
    setup({});
    expect(bash("git commit -m x")).toBeNull();
    expect(repl("require('child_process').execSync('git commit -m x')")).toBeNull();
  });

  it("allows a commit for a task with no epic", () => {
    setup({ approvals_in_manager: true }, false);
    expect(bash("git commit -m x")).toBeNull();
  });

  it("allows the manager's epic-record commit on main, path-limited", () => {
    const cmd = "git commit -m 'chore(epic): record 187' -- .claude/epics/e187/state.json";
    expect(landingStops("Bash", { command: cmd })).toEqual(["commit"]);
    expect(decide("Bash", { command: cmd }, MANAGER_SID)).toBeNull();
    expect(decide("Bash", { command: "git -C . commit -m x -- .claude/epics" }, MANAGER_SID)).toBeNull();
  });

  it("allows a plain session that has claimed no task", () => {
    writeSession("plain-187", {});
    expect(decide("Bash", { command: "git commit -am x" }, "plain-187")).toBeNull();
    expect(decide("Bash", { command: "git merge main" }, "plain-187")).toBeNull();
    expect(decide("REPL", { code: "require('child_process').execSync('git commit -m x')" }, "plain-187")).toBeNull();
  });

  it("allows a commit from a session with no active task (the manager, a plain session)", () => {
    expect(decide("Bash", { command: "git commit -m x" }, MANAGER_SID)).toBeNull();
    expect(decide("Bash", { command: "git commit -m x" }, "some-other-session")).toBeNull();
  });
});
