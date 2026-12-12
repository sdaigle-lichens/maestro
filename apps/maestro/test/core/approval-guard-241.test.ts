// `241`: when the approval guard refuses approve or approval-escalate from a session that is not the epic's
// recorded manager, the refusal names the recorded manager, this session's stored name and says to ask the
// user before set-manager. Covers the REAL hook (a child process with a scratch HOME) and the REAL epic CLI,
// plus unit cases for renamedManagerHint. A recorded worker and a session with no stored name get no hint.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

import { renamedManagerHint } from "../../src/core/approval-guard.js";
import { sessionPathsFor } from "../../src/core/session-paths.js";
import { pinnedEnv } from "../helpers/env.js";
import { runScript } from "../helpers/run-script.js";

const HOOK = path.resolve(__dirname, "../../../../plugins/maestro/scripts/maestro-approval-guard.js");
const CLI = path.resolve(__dirname, "../../../../plugins/maestro/scripts/maestro-epic.cjs");

const TASK = "241-foo.md";
const EPIC = "e241";
const MANAGER = "maestro-mgr-recorded";
const RENAMED = "renamed-manager-session";
const WORKER = "wk-241";
const NO_NAME_SID = "sid-241-no-name";
const TASK_OTHER = "241-other.md";
const EPIC_OTHER = "e241b";
const MANAGER_OTHER = "maestro-mgr-other";

const SID = { renamed: "sid-241-renamed", worker: "sid-241-worker", manager: "sid-241-manager" };

const COMMAND = (verb: string, extra = "") =>
  `node .claude/scripts/maestro-epic.cjs ${verb} --task ${TASK} --stop commit --commit abc1234 ${extra}`.trim();

let home: string;
let root: string;

function writeSession(sid: string, name: string, role: "manager" | "worker") {
  const p = sessionPathsFor(path.join(root, ".claude"), sid)!;
  fs.mkdirSync(p.dir, { recursive: true });
  fs.writeFileSync(p.state, JSON.stringify({ session_name: name, session_name_role: role, active_task: TASK }));
}

function writeEpic(slug: string, manager: string | null, workers: string[]) {
  const dir = path.join(root, ".claude", "epics", slug);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(
    path.join(dir, "state.json"),
    JSON.stringify({
      created_at: "2026-01-01T00:00:00.000Z",
      manager: manager ? { name: manager } : null,
      workers: workers.map((name) => ({ name, task: TASK })),
      log: [],
    })
  );
}

function writeTracker() {
  const tasks = path.join(root, ".claude", "maestro-tasks");
  fs.mkdirSync(tasks, { recursive: true });
  fs.writeFileSync(
    path.join(tasks, "status.json"),
    JSON.stringify({ [TASK]: { status: "ready", epic: EPIC }, [TASK_OTHER]: { status: "ready", epic: EPIC_OTHER } })
  );
}

/** Runs the real hook for a Bash call from session `sid`; returns the deny reason, or null when allowed. */
function runHook(command: string, sid: string | null) {
  const env: Record<string, string> = { PATH: process.env.PATH ?? "", HOME: home, CLAUDE_PROJECT_DIR: root };
  const payload: Record<string, unknown> = { tool_name: "Bash", tool_input: { command }, cwd: root };
  if (sid) payload.session_id = sid;
  const r = runScript([HOOK], { env, input: JSON.stringify(payload), encoding: "utf8" });
  expect(r.status).toBe(0);
  if (!r.stdout.trim()) return null;
  const out = JSON.parse(r.stdout).hookSpecificOutput;
  expect(out.permissionDecision).toBe("deny");
  return String(out.permissionDecisionReason);
}

/** Runs the real epic CLI from session `sid` (or with no session id). */
function runCli(args: string[], sid: string | null) {
  const out = pinnedEnv(home, { MAESTRO_APPROVALS_DIR: path.join(home, "approvals") });
  out.CLAUDE_PROJECT_DIR = root;
  delete out.MAESTRO_WORKER_RUNTIME;
  if (sid) out.CLAUDE_CODE_SESSION_ID = sid;
  else delete out.CLAUDE_CODE_SESSION_ID;
  return runScript([CLI, ...args], { cwd: root, encoding: "utf8", env: out });
}

beforeEach(() => {
  home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "g241-")));
  root = path.join(home, "proj");
  fs.mkdirSync(path.join(root, ".claude"), { recursive: true });
  fs.writeFileSync(
    path.join(root, ".claude", "maestro.json"),
    JSON.stringify({ version: 3, approvals_in_manager: true })
  );
  writeTracker();
  // The recorded manager is MANAGER; this epic's worker is WORKER. The session now stored as RENAMED is not on any epic.
  writeEpic(EPIC, MANAGER, [WORKER]);
  writeSession(SID.renamed, RENAMED, "manager");
  writeSession(SID.worker, WORKER, "worker");
});

afterEach(() => fs.rmSync(home, { recursive: true, force: true }));

describe("the hook names the recorded manager to a renamed manager (241)", () => {
  it.each([
    ["approve", COMMAND("approve", "--decision approved")],
    ["approval-escalate", COMMAND("approval-escalate", "--reason user-approval")],
  ])("%s from a renamed session is refused with both names, the hint and the set-manager command", (_verb, command) => {
    const reason = runHook(command, SID.renamed);
    expect(reason).not.toBeNull();
    expect(reason).toMatch(/only the epic's manager session/);
    expect(reason).toContain(`"${EPIC}" has manager "${MANAGER}"`);
    expect(reason).toContain(`This session is named "${RENAMED}"`);
    expect(reason).toContain("ask the user to confirm, then run `maestro-epic.cjs set-manager e241`");
  });

  it("with --task naming another epic, the hint names that epic's manager and slug", () => {
    writeEpic(EPIC_OTHER, MANAGER_OTHER, []);
    const reason = runHook(
      `node .claude/scripts/maestro-epic.cjs approve --task ${TASK_OTHER} --stop commit --commit abc1234 --decision approved`,
      SID.renamed
    );
    expect(reason).toContain(`"${EPIC_OTHER}" has manager "${MANAGER_OTHER}"`);
    expect(reason).toMatch(/set-manager e241b/);
    expect(reason).not.toContain(`"${EPIC}" has manager`);
  });

  it("with no --task and two epics, each epic and its manager are listed and the slug shows as <slug>", () => {
    writeEpic(EPIC_OTHER, MANAGER_OTHER, []);
    const reason = runHook(
      "node .claude/scripts/maestro-epic.cjs approve --stop commit --commit abc1234 --decision approved",
      SID.renamed
    );
    expect(reason).toContain(`"${EPIC}" has manager "${MANAGER}"`);
    expect(reason).toContain(`"${EPIC_OTHER}" has manager "${MANAGER_OTHER}"`);
    expect(reason).toContain("one of them, ask the user to confirm, then run `maestro-epic.cjs set-manager <slug>`");
  });

  it("a manager-only call from the recorded manager is not refused (control)", () => {
    writeSession(SID.manager, MANAGER, "manager");
    expect(runHook(COMMAND("approve", "--decision approved"), SID.manager)).toBeNull();
  });
});

describe("no hint for a recorded worker or a session with no stored name (241)", () => {
  it("a recorded worker is refused without the set-manager hint and keeps the approval-request guidance", () => {
    const reason = runHook(COMMAND("approve", "--decision approved"), SID.worker);
    expect(reason).not.toBeNull();
    expect(reason).toMatch(/only the epic's manager session/);
    expect(reason).toMatch(/approval-request/);
    expect(reason).not.toMatch(/set-manager/);
    expect(reason).not.toMatch(/ask the user to confirm/);
  });

  it("a session with no stored name is refused without the hint", () => {
    const reason = runHook(COMMAND("approve", "--decision approved"), NO_NAME_SID);
    expect(reason).not.toBeNull();
    expect(reason).toMatch(/only the epic's manager session/);
    expect(reason).not.toMatch(/set-manager/);
  });

  it("a call with no session id at all is refused without the hint", () => {
    const reason = runHook(COMMAND("approve", "--decision approved"), null);
    expect(reason).not.toBeNull();
    expect(reason).not.toMatch(/set-manager/);
  });
});

describe("the epic CLI's own refusal says to ask the user before set-manager (241)", () => {
  let commit: string;

  beforeEach(() => {
    const git = (...a: string[]) =>
      spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-C", root, ...a], {
        encoding: "utf8",
        env: pinnedEnv(home, {}),
      });
    git("init", "-q", "-b", "main");
    fs.writeFileSync(path.join(root, "README.md"), "# proj\n");
    git("add", "README.md");
    git("commit", "-q", "-m", "init");
    commit = git("rev-parse", "HEAD").stdout.trim();
  });

  it("a renamed manager's approve is refused with the ask-the-user instruction", () => {
    const r = runCli(
      ["approve", "--task", TASK, "--stop", "commit", "--commit", commit, "--decision", "approved"],
      SID.renamed
    );
    expect(r.status).not.toBe(0);
    const text = r.stdout + r.stderr;
    expect(text).toContain(`only the manager session of "${EPIC}" ("${MANAGER}") runs approve`);
    expect(text).toContain(`this session is "${RENAMED}"`);
    expect(text).toMatch(/ask the user to confirm, then run set-manager e241/);
  });

  it("a recorded worker's approve is still refused (no change to who may approve)", () => {
    const r = runCli(
      ["approve", "--task", TASK, "--stop", "commit", "--commit", commit, "--decision", "approved"],
      SID.worker
    );
    expect(r.status).not.toBe(0);
    expect(r.stdout + r.stderr).toContain(`this session is "${WORKER}"`);
  });
});

describe("renamedManagerHint (241)", () => {
  const one = [{ slug: "e1", manager: "M", workers: ["W"] }];

  it("is empty for a session with no stored name, and for no epics", () => {
    expect(renamedManagerHint("", one)).toBe("");
    expect(renamedManagerHint(null, one)).toBe("");
    expect(renamedManagerHint(undefined, one)).toBe("");
    expect(renamedManagerHint("X", [])).toBe("");
  });

  it("is empty for a recorded worker of any listed epic", () => {
    expect(renamedManagerHint("W", one)).toBe("");
    expect(renamedManagerHint("W", [{ slug: "e0", manager: "M0", workers: [] }, ...one])).toBe("");
  });

  it("names the one epic's manager and slug, and tells the session to ask the user", () => {
    const text = renamedManagerHint("X", one);
    expect(text).toContain('This session is named "X"');
    expect(text).toContain('"e1" has manager "M"');
    expect(text).toContain("ask the user to confirm");
    expect(text).toContain("set-manager e1");
    expect(text).not.toContain("<slug>");
  });

  it("lists every epic with <slug> when there are several", () => {
    const text = renamedManagerHint("X", [...one, { slug: "e2", manager: null, workers: [] }]);
    expect(text).toContain('"e1" has manager "M"');
    expect(text).toContain('"e2" has manager "none recorded"');
    expect(text).toContain("set-manager <slug>");
  });
});
