// `427`: a record-settled worker in a scratch project, for tests that run the REAL approval-guard hook as a
// process (`runScript`, the in-process form of the child). The project is a git checkout with a task whose
// epic routes its approvals to the manager (`approvals_in_manager`), a live manager session and a worker
// session that is running that task. No approval record is written, so every landing stop is refused unless
// a test writes one.
//
// The two protection checks of `containerProtections` are set by the caller: `protected` makes the approvals
// folder refuse writes (read-only, mode 0555) and leaves the signing key unreadable (it is never created in
// the scratch HOME); `unprotected` leaves the approvals folder writable. A Docker worker is
// `MAESTRO_WORKER_RUNTIME=docker`; a host session has no such variable.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

import { sessionPathsFor } from "../../src/core/session-paths.js";
import { pinnedEnv } from "./env.js";
import { runScript } from "./run-script.js";

export const TASK = "427-write-only.md";
const EPIC = "e427";
const MANAGER = "maestro-mgr-427abcd";
const MANAGER_SID = "mgr-427-land";
const WORKER_SID = "worker-427-land";

const scripts = path.resolve(__dirname, "../../../../plugins/maestro/scripts");
export const GUARD = path.join(scripts, "maestro-approval-guard.js");

export interface Fixture {
  tmp: string;
  root: string;
  /** The hook's full stdout for one call (`""` when allowed) and its exit status. */
  raw(toolName: string, toolInput: Record<string, unknown>): { status: number | null; stdout: string };
  /** The deny reason, or null when the call is allowed. */
  decide(toolName: string, toolInput: Record<string, unknown>): string | null;
  cleanup(): void;
}

export interface FixtureOptions {
  /** A Docker worker (`MAESTRO_WORKER_RUNTIME=docker`), else a host session. */
  docker: boolean;
  /** Whether the approvals folder stays writable (the protection check fails) or refuses writes. */
  approvalsWritable: boolean;
}

const git = (root: string, env: NodeJS.ProcessEnv, ...args: string[]) =>
  spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-C", root, ...args], {
    encoding: "utf8",
    env,
  });

function writeSession(root: string, sid: string, state: object) {
  const p = sessionPathsFor(path.join(root, ".claude"), sid)!;
  fs.mkdirSync(p.dir, { recursive: true });
  fs.writeFileSync(p.state, JSON.stringify(state));
  return p;
}

export function makeRecordWorker(opts: FixtureOptions): Fixture {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-427-hook-")));
  const root = path.join(tmp, "proj");
  const approvals = path.join(tmp, "approvals");
  fs.mkdirSync(root, { recursive: true });
  const env = (): NodeJS.ProcessEnv => {
    const out = pinnedEnv(tmp, { MAESTRO_APPROVALS_DIR: approvals, CLAUDE_PROJECT_DIR: root });
    if (opts.docker) out.MAESTRO_WORKER_RUNTIME = "docker";
    return out;
  };

  git(root, env(), "init", "-q", "-b", "main");
  fs.writeFileSync(path.join(root, "README.md"), "# proj\n");
  git(root, env(), "add", "README.md");
  git(root, env(), "commit", "-q", "-m", "init");

  fs.mkdirSync(path.join(root, ".claude", "maestro-tasks"), { recursive: true });
  const epicDir = path.join(root, ".claude", "epics", EPIC);
  fs.mkdirSync(epicDir, { recursive: true });
  fs.writeFileSync(
    path.join(epicDir, "state.json"),
    JSON.stringify({ created_at: "2026-01-01T00:00:00.000Z", manager: { name: MANAGER }, workers: [], log: [] })
  );
  const mgr = writeSession(root, MANAGER_SID, { session_name: MANAGER, session_name_role: "manager" });
  fs.writeFileSync(path.join(mgr.dir, "heartbeat"), "");
  writeSession(root, WORKER_SID, {
    active_task: TASK,
    workflow: "Feature",
    plan: { steps: [{ label: "commit", status: "pending" }] },
  });
  fs.writeFileSync(
    path.join(root, ".claude", "maestro.json"),
    JSON.stringify({ version: 3, approvals_in_manager: true })
  );
  fs.writeFileSync(
    path.join(root, ".claude", "maestro-tasks", "status.json"),
    JSON.stringify({ [TASK]: { status: "ready", epic: EPIC } })
  );

  fs.mkdirSync(approvals, { recursive: true });
  if (!opts.approvalsWritable) fs.chmodSync(approvals, 0o555);

  const raw: Fixture["raw"] = (toolName, toolInput) => {
    const r = runScript([GUARD], {
      input: JSON.stringify({ cwd: root, session_id: WORKER_SID, tool_name: toolName, tool_input: toolInput }),
      encoding: "utf8",
      env: env(),
    });
    return { status: r.status, stdout: r.stdout };
  };

  return {
    tmp,
    root,
    raw,
    decide(toolName, toolInput) {
      const r = raw(toolName, toolInput);
      if (r.status !== 0) throw new Error(`hook exited ${r.status}`);
      if (!r.stdout.trim()) return null;
      const out = JSON.parse(r.stdout).hookSpecificOutput as {
        permissionDecision: string;
        permissionDecisionReason: string;
      };
      if (out.permissionDecision !== "deny") throw new Error(`unexpected decision ${out.permissionDecision}`);
      return out.permissionDecisionReason;
    },
    cleanup() {
      if (fs.existsSync(approvals)) fs.chmodSync(approvals, 0o755);
      fs.rmSync(tmp, { recursive: true, force: true });
    },
  };
}
