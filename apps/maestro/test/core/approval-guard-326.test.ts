// `326`: the approval guard's manager-only check now covers `send`, and nothing else in the guard changed.
// The judge (approvalGuardHit) is called on the exact command line the maestro-manager skill prints; the
// real hook (a child process, scratch HOME) proves the manager is allowed and a worker or a renamed session
// is refused. Nothing is run here: the judge only reads the text.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { approvalGuardHit, type ApprovalGuardDirs } from "../../src/core/approval-guard.js";
import { createEpic } from "../../src/core/epics.js";
import { sessionPathsFor } from "../../src/core/session-paths.js";
import { runScript } from "../helpers/run-script.js";
import { findUpPluginRoot } from "../../src/core/install.js";

const HOME = "/tmp/maestro-326-guard-home";
const CWD = "/tmp/maestro-326-guard-proj";
const dirs: ApprovalGuardDirs = {
  home: HOME,
  approvals: path.join(HOME, ".config", "maestro", "approvals"),
  keys: path.join(HOME, ".config", "maestro", "keys"),
};
const bash = (command: string) => approvalGuardHit("Bash", { command }, CWD, dirs);

/** The line the skill prints, with a message file under the project (absolute, as the manager writes it). */
const PRINTED = (file: string) => `node .claude/scripts/maestro-epic.cjs send --task 326-the-task.md --file ${file}`;

describe("the judge: send is a manager-only command (326)", () => {
  it("a send from Bash is a command hit (the manager-only class), like approve", () => {
    expect(bash(PRINTED("/tmp/msg.txt"))).toBe("command");
    expect(bash("node .claude/scripts/maestro-epic.cjs approve --task x.md --stop commit")).toBe("command");
  });

  it("the exact line the skill prints, with a message file holding [, * and / in its path, is the command class, not dynamic", () => {
    expect(bash(PRINTED("/tmp/[msg]*/a/message.txt"))).toBe("command");
    expect(bash(PRINTED(".claude/channels/task-326/[x]*.txt"))).toBe("command");
  });

  it("the judge is the same for a send run from a REPL snippet", () => {
    const code = `require("node:child_process").spawnSync("node", [".claude/scripts/maestro-epic.cjs", "send", "--task", "x.md", "--file", "/tmp/m.txt"]);`;
    expect(approvalGuardHit("REPL", { code }, CWD, dirs)).toBe("command");
  });

  it("text that only mentions send is not a hit (the 221 narrowing holds for the new word)", () => {
    expect(bash("grep -n 'send --task' plugins/maestro/skills/maestro-manager/SKILL.md")).toBeNull();
    expect(bash("echo the manager runs send after review-verdict")).toBeNull();
  });

  it("a herdr pane run with a manager message is not a manager-subcommand hit: it stays the guard's business only as text", () => {
    // Only the epic CLI's `send` is the sanctioned path; the raw herdr line is not classed as a command here.
    expect(bash('herdr pane run w9:p47 "[manager message] ack"')).not.toBe("command");
  });
});

// ------------------------------------------------------- the real hook, manager vs non-manager

const HOOK = path.join(
  findUpPluginRoot(path.dirname(new URL(import.meta.url).pathname))!,
  "scripts",
  "maestro-approval-guard.js"
);
const TASK = "326-the-task.md";
const EPIC = "e326";
const MANAGER = "maestro-mgr-326";
const WORKER = "wk-326";
const SID = { manager: "sid-326-manager", worker: "sid-326-worker", renamed: "sid-326-renamed" };

let home: string;
let root: string;

function writeSession(sid: string, name: string, role: "manager" | "worker") {
  const p = sessionPathsFor(path.join(root, ".claude"), sid)!;
  fs.mkdirSync(p.dir, { recursive: true });
  fs.writeFileSync(p.state, JSON.stringify({ session_name: name, session_name_role: role, active_task: TASK }));
}

/** Runs the real hook for a Bash call from `sid`; the deny reason, or null when allowed. */
function runHook(command: string, sid: string): string | null {
  const env: Record<string, string> = { PATH: process.env.PATH ?? "", HOME: home, CLAUDE_PROJECT_DIR: root };
  const payload = { tool_name: "Bash", tool_input: { command }, cwd: root, session_id: sid };
  const r = runScript([HOOK], { env, input: JSON.stringify(payload), encoding: "utf8" });
  expect(r.status).toBe(0);
  if (!r.stdout.trim()) return null;
  const parsed = JSON.parse(r.stdout).hookSpecificOutput;
  expect(parsed.permissionDecision).toBe("deny");
  return String(parsed.permissionDecisionReason);
}

beforeEach(() => {
  home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "g326-")));
  root = path.join(home, "proj");
  fs.mkdirSync(path.join(root, ".claude", "maestro-tasks"), { recursive: true });
  fs.writeFileSync(
    path.join(root, ".claude", "maestro-tasks", "status.json"),
    JSON.stringify({ [TASK]: { status: "ready", epic: EPIC } })
  );
  fs.writeFileSync(
    path.join(root, ".claude", "maestro.json"),
    JSON.stringify({ version: 3, approvals_in_manager: true })
  );
  createEpic(root, EPIC);
  // the manager is recorded on the epic, the worker is its worker
  const state = path.join(root, ".claude", "epics", EPIC, "state.json");
  fs.writeFileSync(
    state,
    JSON.stringify({
      created_at: "2026-01-01T00:00:00.000Z",
      manager: { name: MANAGER },
      workers: [{ name: WORKER, task: TASK, runtime: "docker" }],
      log: [],
    })
  );
  writeSession(SID.manager, MANAGER, "manager");
  writeSession(SID.worker, WORKER, "worker");
  writeSession(SID.renamed, "renamed-session-326", "manager");
});

afterEach(() => fs.rmSync(home, { recursive: true, force: true }));

describe("the hook: only the epic's manager may send (326)", () => {
  const COMMAND = `node .claude/scripts/maestro-epic.cjs send --task ${TASK} --file /tmp/msg.txt`;

  it("the recorded manager's send is allowed (control)", () => {
    expect(runHook(COMMAND, SID.manager)).toBeNull();
  });

  it("a recorded worker's send is refused, with the guard's manager-only reason naming send", () => {
    const reason = runHook(COMMAND, SID.worker);
    expect(reason).not.toBeNull();
    expect(reason).toMatch(/only the epic's manager session/);
    expect(reason).toMatch(/\bsend\b/);
  });

  it("a manager-named session that is not the recorded manager is refused", () => {
    expect(runHook(COMMAND, SID.renamed)).not.toBeNull();
  });
});
