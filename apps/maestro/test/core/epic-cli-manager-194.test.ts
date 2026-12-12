// `194`, review round 3: the epic CLI refuses a manager-only command from a session known by a
// non-manager name, and set-manager refuses to make a recorded worker the manager. The guard hook is
// the first line; these are the second, so they run with the real CLI and a real session file.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";

import { sessionPathsFor } from "../../src/core/session-paths.js";
import { pinnedEnv } from "../helpers/env.js";
import { runScript } from "../helpers/run-script.js";

const CLI = path.resolve(__dirname, "../../../../plugins/maestro/scripts/maestro-epic.cjs");
// The name a session gets when it has none of its own: the same function the CLI uses to recognise one.
const { sessionNameFor } = createRequire(__filename)("../../../../plugins/maestro/scripts/lib/maestro-session.cjs") as {
  sessionNameFor: (sessionId: string, role: string) => string | null;
};

const TASK = "194-foo.md";
const EPIC = "e194";
const MANAGER = "maestro-mgr-cli194";
const WORKER = "wk-194-cli";
const MANAGER_SID = "mgr-cli-194";
const WORKER_SID = "wk-cli-194";

let tmp: string;
let root: string;
let commit: string;

function env(sid?: string) {
  const out = pinnedEnv(tmp, { MAESTRO_APPROVALS_DIR: path.join(tmp, "approvals") });
  out.CLAUDE_PROJECT_DIR = root;
  delete out.MAESTRO_WORKER_RUNTIME;
  if (sid) out.CLAUDE_CODE_SESSION_ID = sid;
  else delete out.CLAUDE_CODE_SESSION_ID;
  return out;
}

/** Run the CLI from the calling session `sid` (or with no session id at all). */
const cli = (args: string[], sid?: string) => runScript([CLI, ...args], { cwd: root, encoding: "utf8", env: env(sid) });

function session(sid: string, name: string, role: "manager" | "worker") {
  const p = sessionPathsFor(path.join(root, ".claude"), sid)!;
  fs.mkdirSync(p.dir, { recursive: true });
  fs.writeFileSync(p.state, JSON.stringify({ session_name: name, session_name_role: role, active_task: TASK }));
}

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-194-cli-")));
  root = path.join(tmp, "proj");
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
    JSON.stringify({
      created_at: "2026-01-01T00:00:00.000Z",
      manager: { name: MANAGER },
      workers: [{ name: WORKER, task: TASK }],
      log: [],
    })
  );
  session(MANAGER_SID, MANAGER, "manager");
  session(WORKER_SID, WORKER, "worker");
});

afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

describe("approve and approval-escalate from a worker session are refused by the CLI (194, round 3)", () => {
  it.each([
    ["approve", ["approve", "--task", TASK, "--stop", "commit", "--commit", "", "--decision", "approved"]],
    [
      "approval-escalate",
      ["approval-escalate", "--task", TASK, "--stop", "commit", "--commit", "", "--reason", "user-approval"],
    ],
  ])("%s run by the worker is refused and names the manager", (_name, args) => {
    const withCommit = args.map((a) => (a === "" ? commit : a));
    const r = cli(withCommit, WORKER_SID);
    expect(r.status).not.toBe(0);
    expect(r.stdout + r.stderr).toContain(`only the manager session of "${EPIC}" ("${MANAGER}") runs`);
    expect(r.stdout + r.stderr).toContain(`this session is "${WORKER}"`);
    expect(r.stdout).not.toContain("[approval-escalation:");
  });

  it("approval-escalate run by the manager session prints the marked question", () => {
    const r = cli(
      ["approval-escalate", "--task", TASK, "--stop", "commit", "--commit", commit, "--reason", "user-approval"],
      MANAGER_SID
    );
    expect(r.status).toBe(0);
    expect(r.stdout).toMatch(/\[approval-escalation:/);
  });
});

describe("set-manager refuses a recorded worker of the epic (194, round 3)", () => {
  it("a typed worker name from a session with no stored name is refused, and the manager is unchanged", () => {
    // A session with no name of its own (a generated one) may type the name it wants; that name is checked.
    const unnamed = "unnamed-mgr-194";
    session(unnamed, sessionNameFor(unnamed, "manager")!, "manager");
    const r = cli(["set-manager", EPIC, WORKER], unnamed);
    expect(r.status).not.toBe(0);
    expect(r.stdout + r.stderr).toContain(
      `"${WORKER}" is a recorded worker of "${EPIC}": a worker is never its manager`
    );
    const state = JSON.parse(fs.readFileSync(path.join(root, ".claude", "epics", EPIC, "state.json"), "utf8"));
    expect(state.manager.name).toBe(MANAGER);
  });

  it("a named manager session cannot re-point the manager at a worker's name: its own stored name is kept", () => {
    const r = cli(["set-manager", EPIC, WORKER], MANAGER_SID);
    expect(r.status).toBe(0);
    const state = JSON.parse(fs.readFileSync(path.join(root, ".claude", "epics", EPIC, "state.json"), "utf8"));
    expect(state.manager.name).toBe(MANAGER);
  });

  it("a worker session cannot take the manager name by setting it to itself", () => {
    const r = cli(["set-manager", EPIC, WORKER], WORKER_SID);
    expect(r.status).not.toBe(0);
    expect(r.stdout + r.stderr).toContain("a worker is never its manager");
  });

  it("a name that is no worker of the epic is set, as before, from a session with no stored name", () => {
    const unnamed = "unnamed-mgr-194b";
    session(unnamed, sessionNameFor(unnamed, "manager"), "manager");
    const r = cli(["set-manager", EPIC, "maestro-mgr-renamed"], unnamed);
    expect(r.status).toBe(0);
    const state = JSON.parse(fs.readFileSync(path.join(root, ".claude", "epics", EPIC, "state.json"), "utf8"));
    expect(state.manager.name).toBe("maestro-mgr-renamed");
  });
});
