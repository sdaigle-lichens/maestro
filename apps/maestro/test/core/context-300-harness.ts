// `300` test harness: a real project (or task worktree) with the runtime installed, and the INSTALLED
// hook scripts run through runScript, exactly as Claude Code runs them. HOME is a throwaway folder
// (pinnedEnv), the global sqlite stores are installed into it, and nothing reads the real HOME.
// Imported by context-*-300.test.ts only; it is not a test file itself.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect } from "vitest";

import { installRuntime, findUpPluginRoot } from "../../src/core/install.js";
import { writeConfig } from "../../src/core/config.js";
import { channelScopeOf, channelRelPath, formatStampedContent } from "../../src/core/handoff-channels.js";
import { handoffRoutes } from "../../src/core/handoff-routes.js";
import { payloadRoutes } from "../../src/core/handoff-payload.js";
import { pinnedEnv } from "../helpers/env.js";
import { fromTemplate } from "../helpers/template.js";
import { runScript } from "../helpers/run-script.js";

const here = path.dirname(fileURLToPath(import.meta.url));
export const PLUGIN_ROOT = findUpPluginRoot(here)!;

/** This worktree's own maestro.json: the real workflows the size matrix walks. Read as data only. */
export const REPO_CONFIG_PATH = path.resolve(here, "../../../../.claude/maestro.json");

export const TASK = "001-a.md";
export const SESSION_ROOT = "sess-300-root";
export const SESSION_WT = "sess-300-worker";

export interface Harness {
  tmp: string;
  home: string;
  /** The main checkout (a git repo with the runtime installed and a prepared worktree). */
  root: string;
  /** The task worktree a worker session runs in (`worker-worktree` made it). */
  wt: string;
}

export function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", ...args], {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

/** Runs `projectDir`'s installed script (`.claude/scripts/<name>`) as a session started there would. */
export function script(
  h: Harness,
  projectDir: string,
  name: string,
  args: string[],
  opts: { input?: unknown; session?: string; env?: NodeJS.ProcessEnv } = {}
): string {
  const r = runScript([path.join(projectDir, ".claude", "scripts", name), ...args], {
    cwd: projectDir,
    encoding: "utf8",
    env: pinnedEnv(h.home, {
      CLAUDE_PROJECT_DIR: projectDir,
      CLAUDE_CODE_SESSION_ID: opts.session ?? SESSION_ROOT,
      ...(opts.env ?? {}),
    }),
    ...(opts.input !== undefined ? { input: JSON.stringify(opts.input) } : {}),
  });
  expect(r.status, r.stderr + r.stdout).toBe(0);
  return r.stdout;
}

export async function makeHarness(key: string, config: unknown): Promise<Harness> {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), `maestro-300-${key}-`)));
  const home = path.join(tmp, "home");
  fs.mkdirSync(path.join(home, ".claude"), { recursive: true });
  const root = await fromTemplate(`repo-300-${key}`, path.join(tmp, "repo"), async (dir) => {
    fs.mkdirSync(path.join(dir, ".claude", "maestro-tasks"), { recursive: true });
    git(dir, "init", "-q", "-b", "main");
    writeConfig(dir, config as never);
    const store = (n: string) => path.join(path.dirname(dir), `${n}.sqlite`);
    await installRuntime(dir, PLUGIN_ROOT, store("r"), store("p"), store("h"));
    fs.writeFileSync(path.join(dir, "app.txt"), "main\n");
    fs.writeFileSync(path.join(dir, ".claude", "maestro-tasks", TASK), "# a\n\n## Blocked by\n\nNone\n");
    git(dir, "add", "-A");
    git(dir, "commit", "-q", "-m", "init");
    git(dir, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main");
  });
  const h: Harness = { tmp, home, root, wt: path.join(tmp, "repo-task-001") };
  // The worktree session: a worker's own `worker-worktree` run in the main checkout, then its session.
  script(h, root, "maestro-task-status.cjs", ["worker-worktree", TASK]);
  fs.mkdirSync(sessionDirOf(h.wt, SESSION_WT), { recursive: true });
  fs.writeFileSync(path.join(sessionDirOf(h.wt, SESSION_WT), "log.jsonl"), '{"kind":"tool_call"}\n');
  script(h, h.wt, "maestro-task-status.cjs", ["claim", TASK], { session: SESSION_WT });
  script(h, h.wt, "maestro-task-status.cjs", ["worktree", TASK], { session: SESSION_WT });
  return h;
}

export function sessionDirOf(projectDir: string, session: string): string {
  return path.join(projectDir, ".claude", "maestro_sessions", session);
}

export function readSessionState(projectDir: string, session: string): Record<string, any> {
  return JSON.parse(fs.readFileSync(path.join(sessionDirOf(projectDir, session), "session.json"), "utf8"));
}

export function readLog(projectDir: string, session: string): Array<Record<string, any>> {
  const file = path.join(sessionDirOf(projectDir, session), "log.jsonl");
  if (!fs.existsSync(file)) return [];
  return fs
    .readFileSync(file, "utf8")
    .split("\n")
    .filter((l) => l.trim())
    .map((l) => JSON.parse(l));
}

/** Where a session's sessions/ folder is: the worker's worktree session, or the main checkout's. */
export type Kind = "main" | "docker" | "worktree";

export interface Where {
  projectDir: string;
  session: string;
  env: NodeJS.ProcessEnv;
}

export function whereOf(h: Harness, kind: Kind): Where {
  if (kind === "worktree") return { projectDir: h.wt, session: SESSION_WT, env: {} };
  return {
    projectDir: h.root,
    session: SESSION_ROOT,
    env: kind === "docker" ? { MAESTRO_WORKER_RUNTIME: "docker" } : {},
  };
}

/** Picks the workflow for a session, exactly as Step 2 does. */
export function pickWorkflow(h: Harness, kind: Kind, workflow: string): void {
  const w = whereOf(h, kind);
  const args = kind === "worktree" ? [workflow, "--task", TASK] : [workflow];
  script(h, w.projectDir, "maestro-set-session-workflow.cjs", args, { session: w.session, env: w.env });
}

/** The scope this session's lanes live in (`task-NNN` for the worker, `session-<id8>` for the main). */
export function scopeOf(h: Harness, kind: Kind): string {
  const w = whereOf(h, kind);
  return channelScopeOf(kind === "worktree" ? h.wt : h.root, w.session);
}

/** The main checkout's absolute lane path for a receiver's file (what a worktree session writes too). */
export function laneAbs(h: Harness, scope: string, receiver: string, fileName: string): string {
  return path.join(h.root, channelRelPath(scope, receiver, fileName));
}

/** Writes a same-run hand-off into `receiver`'s lane (stamped with the session's current run id). */
export function putHandoff(h: Harness, kind: Kind, receiver: string, fileName: string, body: string): string {
  const w = whereOf(h, kind);
  const runId = readSessionState(w.projectDir, w.session).run_id;
  expect(runId, "a session's run id is minted by its first hook run").toBeTruthy();
  const file = laneAbs(h, scopeOf(h, kind), receiver, fileName);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, formatStampedContent(body, runId));
  return file;
}

/** Removes a receiver's whole lane for the scope (between matrix cases). */
export function clearLane(h: Harness, kind: Kind, receiver: string): void {
  fs.rmSync(path.join(h.root, ".claude", "channels", scopeOf(h, kind), receiver), { recursive: true, force: true });
}

/** Runs SubagentStart for one agent run and returns its additionalContext ("" when none). */
export function start(h: Harness, kind: Kind, agentType: string, agentId: string): string {
  const w = whereOf(h, kind);
  const out = script(h, w.projectDir, "maestro-inject-agent-context.cjs", [], {
    session: w.session,
    env: w.env,
    input: {
      cwd: kind === "worktree" ? h.wt : h.root,
      session_id: w.session,
      hook_event_name: "SubagentStart",
      agent_type: agentType,
      agent_id: agentId,
    },
  });
  return out.trim() ? (JSON.parse(out).hookSpecificOutput.additionalContext as string) : "";
}

/** Runs SubagentStop for one agent run with its final message. */
export function stop(h: Harness, kind: Kind, agentType: string, agentId: string, message: string): void {
  const w = whereOf(h, kind);
  script(h, w.projectDir, "maestro-subagent-log.cjs", [], {
    session: w.session,
    env: w.env,
    input: {
      cwd: kind === "worktree" ? h.wt : h.root,
      session_id: w.session,
      hook_event_name: "SubagentStop",
      agent_type: agentType,
      agent_id: agentId,
      last_assistant_message: message,
    },
  });
}

/** Runs the final SessionEnd of a session with a given reason. */
export function sessionEnd(h: Harness, kind: Kind, reason: string): void {
  const w = whereOf(h, kind);
  script(h, w.projectDir, "maestro-session-cleanup.cjs", [], {
    session: w.session,
    env: w.env,
    input: { cwd: kind === "worktree" ? h.wt : h.root, session_id: w.session, hook_event_name: "SessionEnd", reason },
  });
}

/** Every absolute path a context names (a Read target), so a test can check each one exists. */
export function pathsIn(ctx: string): string[] {
  const found = new Set<string>();
  for (const m of ctx.matchAll(/`(\/[^`\s]+\.md)`/g)) found.add(m[1]);
  return [...found];
}

/** The HANDOFF labels a workflow agent is told to emit, read from the config's edges. */
export function expectedLabels(config: any, workflow: string, agentType: string): string[] {
  const wf = (config.workflows || []).find((w: any) => w.name === workflow);
  if (!wf) return [];
  const agentOf = (nodeId: string) => {
    const node = wf.nodes.find((n: any) => n.id === nodeId);
    if (!node || !node.instance) return null;
    const inst = (config.workflow_instances || []).find((i: any) => i.name === node.instance);
    return inst ? inst.agent : null;
  };
  const labels = new Set<string>();
  for (const e of wf.edges) {
    if (agentOf(e.from) !== agentType) continue;
    if (e.kind === "success") labels.add("success");
    else if (e.kind === "condition" && e.label) labels.add(e.label);
  }
  return [...labels];
}

/** The receivers a workflow agent routes to (its agent-node successors). */
// The receivers whose payload file the hook must name: the routes of `agentType` that the payload
// resolver (the same one SubagentStart and the SubagentStop check use) resolves to a protocol. A route
// with no template anywhere (project file, global row, seed) is skipped by design, so it names no file.
export function expectedReceivers(config: any, workflow: string, agentType: string, projectDir: string): string[] {
  const wf = (config.workflows || []).find((w: any) => w.name === workflow);
  if (!wf) return [];
  const routes = handoffRoutes([wf], config.workflow_instances).filter((r) => r.sender === agentType && r.receiver);
  const resolved = payloadRoutes(projectDir, "task-001", routes, () => null, null);
  return [...new Set(resolved.map((r) => r.receiver))];
}

export function readRepoConfig(): any {
  return JSON.parse(fs.readFileSync(REPO_CONFIG_PATH, "utf8"));
}

export const BIG_BODY = (tag: string, n: number) =>
  `${tag}\n` + Array.from({ length: Math.ceil(n / 60) }, (_, i) => `payload line ${i} ${"x".repeat(40)}`).join("\n");
