// `219`: shared fixtures for the escalation-answer tests. A real git checkout, an epic with a manager
// session, and the plugin's own scripts run as children with a pinned HOME, so nothing touches the
// developer's approvals or keys. The PostToolUse payloads come from the hand-built fixtures in
// test/fixtures/escalation-answer-219/ (built from the documented tool_response shape, not captured live).

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

import { addWorker, removeWorker } from "../../src/core/epics.js";
import { sessionPathsFor } from "../../src/core/session-paths.js";
import { pinnedEnv } from "./env.js";
import { hookProofEnv } from "./hook-proof.js";
import { runScript, type RunResult } from "./run-script.js";

export const scripts = path.resolve(__dirname, "../../../../plugins/maestro/scripts");
export const GATE = path.join(scripts, "maestro-human-review-gate.js");
export const CLI = path.join(scripts, "maestro-epic.cjs");
export const LIB = path.join(scripts, "lib");

export const FIXTURE_DIR = path.resolve(__dirname, "../fixtures/escalation-answer-219");
export const FIXTURE_NAMES = ["answers-map.json", "sentence.json", "content-blocks.json", "multi-select.json"] as const;

export const TASK = "219-foo.md";
export const EPIC = "e219";
export const MANAGER = "maestro-mgr-219abcd";
export const MANAGER_SID = "mgr-219-answer";
export const WORKER_SID = "worker-219-answer";
export const REJECT_REASON = "the tests do not cover the new branch";

export interface Ctx {
  tmp: string;
  root: string;
  approvals: string;
  commit: string;
}

/** A fresh temp project with a git checkout, a task in an epic and a manager recorded for it. */
export function makeProject(prefix: string): Ctx {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
  const root = path.join(tmp, "proj");
  fs.mkdirSync(root, { recursive: true });
  const ctx: Ctx = { tmp, root, approvals: path.join(tmp, "approvals"), commit: "" };
  spawnSync("git", ["init", "-q", "-b", "main", root], { env: env(ctx) });
  fs.writeFileSync(path.join(root, "README.md"), "# proj\n");
  git(ctx, "add", "README.md");
  git(ctx, "commit", "-q", "-m", "init");
  ctx.commit = git(ctx, "rev-parse", "HEAD");

  const tasks = path.join(root, ".claude", "maestro-tasks");
  fs.mkdirSync(tasks, { recursive: true });
  // No approval flags: the record must not depend on maestro.json (the recording gate is gone).
  fs.writeFileSync(path.join(root, ".claude", "maestro.json"), JSON.stringify({ version: 3 }));
  fs.writeFileSync(path.join(tasks, "status.json"), JSON.stringify({ [TASK]: { status: "ready", epic: EPIC } }));
  const epicDir = path.join(root, ".claude", "epics", EPIC);
  fs.mkdirSync(epicDir, { recursive: true });
  fs.writeFileSync(
    path.join(epicDir, "state.json"),
    JSON.stringify({ created_at: "2026-01-01T00:00:00.000Z", manager: { name: MANAGER }, workers: [], log: [] })
  );
  // A live manager: the recorded manager name is held by a session whose log was just written
  // (isSessionLive reads the log's mtime when there is no heartbeat). Without it the worker's route is
  // ask-here, and approval-check answers NOT-APPLICABLE, which is not the case these tests cover.
  const managerPaths = writeSession(ctx, MANAGER_SID, { session_name: MANAGER, session_name_role: "manager" });
  fs.writeFileSync(managerPaths.log, "");
  return ctx;
}

export function removeProject(ctx: Ctx) {
  fs.rmSync(ctx.tmp, { recursive: true, force: true });
}

export function env(ctx: { tmp: string; approvals: string; root?: string }, extra: Record<string, string> = {}) {
  const out = pinnedEnv(ctx.tmp, { MAESTRO_APPROVALS_DIR: ctx.approvals, ...extra });
  out.CLAUDE_PROJECT_DIR = ctx.root ?? path.join(ctx.tmp, "proj");
  delete out.MAESTRO_WORKER_RUNTIME;
  return out;
}

export function git(ctx: Ctx, ...args: string[]) {
  return spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-C", ctx.root, ...args], {
    encoding: "utf8",
    env: env(ctx),
  }).stdout.trim();
}

export function writeSession(ctx: Ctx, sid: string, state: object) {
  const p = sessionPathsFor(path.join(ctx.root, ".claude"), sid)!;
  fs.mkdirSync(p.dir, { recursive: true });
  fs.writeFileSync(p.state, JSON.stringify(state));
  return p;
}

/** Run the epic CLI in the project. `docker` sets the container runtime the worker would have. */
export function cli(ctx: Ctx, args: string[], runtime?: "docker"): RunResult {
  const e = env(ctx);
  if (runtime) Object.assign(e, { MAESTRO_WORKER_RUNTIME: runtime, ...hookProofEnv(ctx.root) });
  return runScript([CLI, ...args], { cwd: ctx.root, encoding: "utf8", env: e });
}

/** The question the manager's approval-escalate printed (its marker included). */
export function escalate(ctx: Ctx, stop: "human review" | "commit" | "merge", commit = ctx.commit) {
  const r = cli(ctx, [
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
  if (r.status !== 0) throw new Error(`approval-escalate failed: ${r.stdout}${r.stderr}`);
  const m = r.stdout.match(/^\s*(\[approval-escalation:[^\n]*)$/m);
  if (!m) throw new Error(`no escalation question in: ${r.stdout}`);
  return m[1]!.trim();
}

export type Route = "ask-manager" | "ask-here" | "manager-judges";

// The worker launch settings that give each approval route (approvalRoute). manager-judges is a
// containerized worker under manager_approval, so its commands run with the docker runtime.
const WORKER_BY_ROUTE = {
  "ask-manager": { runtime: "host", manager_approval: false, approvals_in_manager: true },
  "ask-here": { runtime: "host", manager_approval: false, approvals_in_manager: false },
  "manager-judges": { runtime: "docker", manager_approval: true, approvals_in_manager: true },
} as const;

/** Re-records the epic's worker for route, through the same API the setup uses. Returns the runtime its commands run with. */
export function setWorkerRoute(ctx: Ctx, route: Route): "docker" | undefined {
  const settings = WORKER_BY_ROUTE[route];
  removeWorker(ctx.root, EPIC, "w-219");
  addWorker(ctx.root, EPIC, "w-219", TASK, undefined, settings);
  return settings.runtime === "docker" ? "docker" : undefined;
}

/** A PostToolUse payload built from a hand-built fixture (documented tool_response shape, not captured live), with `question` and `answer` filled in. */
export function captured(ctx: Ctx, name: string, question: string, answer: string, session = MANAGER_SID) {
  const esc = (s: string) => JSON.stringify(s).slice(1, -1);
  const raw = fs
    .readFileSync(path.join(FIXTURE_DIR, name), "utf8")
    .replaceAll("__QUESTION__", esc(question))
    .replaceAll("__ANSWER__", esc(answer));
  return { ...(JSON.parse(raw) as Record<string, unknown>), session_id: session, cwd: ctx.root };
}

/** The recording hook (PostToolUse) run with a payload. `script` lets a test run a broken copy. */
export function runPost(ctx: Ctx, payload: object, script = GATE, extraEnv: Record<string, string> = {}) {
  return spawnSync("node", [script], {
    input: JSON.stringify(payload),
    encoding: "utf8",
    env: env(ctx, extraEnv),
  });
}

/** The hook's JSON output, or null when it printed nothing. */
export function hookOut(stdout: string): Record<string, any> | null {
  return stdout ? (JSON.parse(stdout) as Record<string, any>) : null;
}
