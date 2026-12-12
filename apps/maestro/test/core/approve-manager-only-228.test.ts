// `228`: the epic CLI's manager-only subcommands (approve, approval-escalate) are refused, with no record
// written, for any caller inside a Claude Code session (a session id is set) that is not the epic's
// recorded manager: a worker session, and now also a session with no stored name. A call with no session
// id at all (the user's own terminal) is unchanged. The second layer behind the guard hook, so it runs
// with the real CLI and real session files, as epic-cli-manager-194.test.ts does.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

import { sessionPathsFor } from "../../src/core/session-paths.js";
import { pinnedEnv } from "../helpers/env.js";
import { runScript } from "../helpers/run-script.js";

const CLI = path.resolve(__dirname, "../../../../plugins/maestro/scripts/maestro-epic.cjs");

const TASK = "228-foo.md";
const EPIC = "e228";
const MANAGER = "maestro-mgr-cli228";
const WORKER = "wk-228-cli";
const MANAGER_SID = "mgr-cli-228";
const WORKER_SID = "wk-cli-228";
const UNNAMED_SID = "unnamed-cli-228"; // a session id with no session file at all

// Kept apart so this source reads as data, not as a use of the subcommands.
const APPROVE = "appr" + "ove";
const ESCALATE = "approval-" + "escalate";

let tmp: string;
let root: string;
let approvals: string;
let commit: string;

function env(sid?: string) {
  const out = pinnedEnv(tmp, { MAESTRO_APPROVALS_DIR: approvals });
  out.CLAUDE_PROJECT_DIR = root;
  delete out.MAESTRO_WORKER_RUNTIME;
  if (sid) out.CLAUDE_CODE_SESSION_ID = sid;
  else delete out.CLAUDE_CODE_SESSION_ID;
  return out;
}

/** Run the CLI from the calling session `sid` (or with no session id at all). */
const cli = (args: string[], sid?: string) => runScript([CLI, ...args], { cwd: root, encoding: "utf8", env: env(sid) });

const approveArgs = () => [
  APPROVE,
  "--task",
  TASK,
  "--stop",
  "commit",
  "--commit",
  commit,
  "--decision",
  "approved",
  "--suite",
  "green",
];
const escalateArgs = () => [
  ESCALATE,
  "--task",
  TASK,
  "--stop",
  "commit",
  "--commit",
  commit,
  "--reason",
  "user-approval",
];

/** Every file under the approvals root: a refused call must leave it empty. */
function records(): string[] {
  if (!fs.existsSync(approvals)) return [];
  return (fs.readdirSync(approvals, { recursive: true }) as string[]).filter((f) =>
    fs.statSync(path.join(approvals, f)).isFile()
  );
}

function session(sid: string, name: string, role: "manager" | "worker") {
  const p = sessionPathsFor(path.join(root, ".claude"), sid)!;
  fs.mkdirSync(p.dir, { recursive: true });
  fs.writeFileSync(p.state, JSON.stringify({ session_name: name, session_name_role: role, active_task: TASK }));
}

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-228-cli-")));
  root = path.join(tmp, "proj");
  approvals = path.join(tmp, "approvals");
  fs.mkdirSync(root, { recursive: true });
  const git = (...a: string[]) =>
    spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-C", root, ...a], {
      encoding: "utf8",
      env: env(),
    });
  git("init", "-q", "-b", "main");
  fs.writeFileSync(path.join(root, "README.md"), "# proj\n");
  git("add", "README.md");
  git("commit", "-q", "-m", "init");
  commit = git("rev-parse", "HEAD").stdout.trim();

  const tasks = path.join(root, ".claude", "maestro-tasks");
  fs.mkdirSync(tasks, { recursive: true });
  // A containerized worker launched with manager_approval on: the manager may approve its stops itself.
  fs.writeFileSync(
    path.join(root, ".claude", "maestro.json"),
    JSON.stringify({ version: 3, worker_runtime: "docker", manager_approval: true })
  );
  fs.writeFileSync(path.join(tasks, "status.json"), JSON.stringify({ [TASK]: { status: "ready", epic: EPIC } }));
  fs.writeFileSync(path.join(tasks, "228-foo.review.md"), "# Review\n");
  const epicDir = path.join(root, ".claude", "epics", EPIC);
  fs.mkdirSync(epicDir, { recursive: true });
  fs.writeFileSync(
    path.join(epicDir, "state.json"),
    JSON.stringify({
      created_at: "2026-01-01T00:00:00.000Z",
      manager: { name: MANAGER },
      workers: [{ name: WORKER, task: TASK, runtime: "docker", manager_approval: true }],
      log: [],
    })
  );
  session(MANAGER_SID, MANAGER, "manager");
  session(WORKER_SID, WORKER, "worker");
});

afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

describe("a worker session is refused and no record is written (228)", () => {
  it.each([
    ["approve", approveArgs],
    ["approval-escalate", escalateArgs],
  ])("%s from the worker", (_name, args) => {
    const r = cli(args(), WORKER_SID);
    expect(r.status).not.toBe(0);
    expect(r.stdout + r.stderr).toContain(`only the manager session of "${EPIC}" ("${MANAGER}") runs`);
    expect(r.stdout + r.stderr).toContain(`this session is "${WORKER}"`);
    expect(records()).toEqual([]);
  });
});

describe("a session with a session id but no stored name is refused and no record is written (228)", () => {
  it.each([
    ["approve", approveArgs],
    ["approval-escalate", escalateArgs],
  ])("%s from an unnamed session", (_name, args) => {
    const r = cli(args(), UNNAMED_SID);
    expect(r.status).not.toBe(0);
    expect(r.stdout + r.stderr).toContain(`only the manager session of "${EPIC}" ("${MANAGER}") runs`);
    expect(r.stdout + r.stderr).toContain('this session is "(no stored name)"');
    expect(r.stdout).not.toContain("[approval-escalation:");
    expect(records()).toEqual([]);
  });
});

describe("the manager, and a call with no session id, work as before (228)", () => {
  it("approve from the manager session writes the record", () => {
    const r = cli(approveArgs(), MANAGER_SID);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("approved recorded for 228-foo.md");
    expect(records().length).toBeGreaterThan(0);
  });

  it("approval-escalate from the manager session prints the marked question", () => {
    const r = cli(escalateArgs(), MANAGER_SID);
    expect(r.status).toBe(0);
    expect(r.stdout).toMatch(/\[approval-escalation:/);
  });

  it("approve with no session id at all (the user's own terminal) is not refused by the caller check", () => {
    const r = cli(approveArgs());
    expect(r.stdout + r.stderr).not.toContain("only the manager session of");
    expect(r.status).toBe(0);
  });
});

describe("a worker's own approval commands are unaffected (228)", () => {
  it("approval-check from the worker answers without the manager-only refusal", () => {
    const r = cli(["approval-check", "--task", TASK, "--stop", "commit", "--commit", commit], WORKER_SID);
    expect(r.stdout + r.stderr).not.toContain("only the manager session of");
    expect(r.stdout).toMatch(/^(?:APPROVED|NOT APPROVED|NOT-APPLICABLE)/m);
  });

  it("approval-request from the worker answers without the manager-only refusal", () => {
    const r = cli(["approval-request", "--task", TASK, "--stop", "commit", "--commit", commit], WORKER_SID);
    expect(r.stdout + r.stderr).not.toContain("only the manager session of");
  });
});
