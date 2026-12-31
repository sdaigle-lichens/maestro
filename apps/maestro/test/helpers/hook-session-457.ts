// `457` fixture: a project with a real runtime install, one session on one workflow, and the installed
// scripts run for it the way Claude Code calls them: SubagentStart (log, then injection), SubagentStop,
// and the CLIs the orchestrator runs. HOME and CLAUDE_CODE_SESSION_ID are pinned. Nothing is mocked.

import { expect } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { writeConfig } from "../../src/core/config.js";
import { findUpPluginRoot, installRuntime } from "../../src/core/install.js";
import type { MaestroConfigV3 } from "../../src/core/types.js";
import { pinnedEnv } from "./env.js";
import { runScript } from "./run-script.js";
import { fromTemplate } from "./template.js";

const PLUGIN_ROOT = findUpPluginRoot(path.dirname(fileURLToPath(import.meta.url)))!;
const SESS = "sess-457-aaa";
export const SCOPE = "task-457";

export type Edge = [from: string, to: string, label?: string];

/** A one-workflow config ("feature"): agent nodes, an optional extra node per id, `success` when no label. */
export function configOf(agents: string[], edges: Edge[], over: Record<string, object> = {}): MaestroConfigV3 {
  const extra = Object.keys(over).filter((id) => !agents.includes(id));
  return {
    version: 3,
    agents_available: agents,
    skills_available: [],
    workflow_instances: agents.map((a) => ({
      name: a,
      agent: a,
      loaded_skills: [],
      referenced_skills: [],
      ...over[a],
    })),
    workflows: [
      {
        name: "feature",
        nodes: [
          ...agents.map((a, i) => ({ id: a, type: "agent", instance: a, position: { x: 0, y: 100 * (i + 1) } })),
          ...extra.map((id, i) => ({ id, position: { x: 200, y: 100 * (i + 1) }, ...over[id] })),
        ],
        edges: edges.map(([from, to, label]) => ({
          from,
          to,
          kind: label ? "condition" : "success",
          ...(label ? { label } : {}),
          sourceHandle: "bottom",
          targetHandle: "top",
        })),
      },
    ],
    rules: [],
  } as unknown as MaestroConfigV3;
}

export interface HookSession {
  root: string;
  run: (name: string, args: string[], input?: unknown) => string;
  /** Both SubagentStart hooks; returns the context the agent is given. */
  start: (agent: string, id: string) => string;
  /** The stop hook's output for this final message. */
  stop: (agent: string, id: string, message: string) => string;
  /** A stop with no hand-back in the run's transcript, which gets this report only after the hook returned. */
  stopThenHandback: (agent: string, id: string, message: string) => void;
  write: (receiver: string, file: string, body: string) => void;
  state: () => Record<string, any>;
  logFile: string;
  log: () => Record<string, any>[];
}

/** Install `cfg` under `<tmp>/repo` (once per `key` and test file) and record its workflow and task. */
export async function hookSession(tmp: string, key: string, cfg: MaestroConfigV3): Promise<HookSession> {
  const home = path.join(tmp, "home");
  fs.mkdirSync(home, { recursive: true });
  const root = await fromTemplate(key, path.join(tmp, "repo"), async (dir) => {
    execFileSync("git", ["init", "-q"], { cwd: dir });
    writeConfig(dir, cfg);
    const db = (name: string) => path.join(path.dirname(dir), name);
    await installRuntime(dir, PLUGIN_ROOT, db("report.sqlite"), db("tags.sqlite"), db("handoff.sqlite"));
  });
  const run = (name: string, args: string[], input?: unknown) => {
    const r = runScript([path.join(root, ".claude", "scripts", name), ...args], {
      encoding: "utf8",
      env: pinnedEnv(home, { CLAUDE_PROJECT_DIR: root, CLAUDE_CODE_SESSION_ID: SESS, MAESTRO_HANDBACK_WAIT_MS: "0" }),
      ...(input !== undefined ? { input: JSON.stringify(input) } : {}),
    });
    expect(r.status, `${name}: ${r.stderr}`).toBe(0);
    return r.stdout ?? "";
  };
  const event = (name: string, agent: string, id: string, extra = {}) => ({
    cwd: root,
    session_id: SESS,
    hook_event_name: name,
    agent_type: agent,
    agent_id: id,
    ...extra,
  });
  const sess = path.join(root, ".claude", "maestro_sessions", SESS);
  run("maestro-set-session-workflow.cjs", ["feature", "--task", "457-x.md"]);
  return {
    root,
    run,
    start: (agent, id) => {
      run("maestro-subagent-log.cjs", [], event("SubagentStart", agent, id));
      const out = run("maestro-inject-agent-context.cjs", [], event("SubagentStart", agent, id));
      return out.trim() ? (JSON.parse(out).hookSpecificOutput.additionalContext as string) : "";
    },
    stop: (agent, id, message) =>
      run("maestro-subagent-log.cjs", [], event("SubagentStop", agent, id, { last_assistant_message: message })),
    stopThenHandback: (agent, id, message) => {
      const file = path.join(tmp, `${id}.jsonl`);
      const ts = new Date(Date.now() + 1).toISOString();
      const line = (type: string, content: unknown) =>
        JSON.stringify({ type, timestamp: ts, message: { role: type, content } }) + "\n";
      fs.writeFileSync(file, line("user", "do it") + line("assistant", [{ type: "text", text: "Waiting." }]));
      run("maestro-subagent-log.cjs", [], event("SubagentStop", agent, id, { agent_transcript_path: file }));
      fs.appendFileSync(
        file,
        line("assistant", [{ type: "tool_use", id: "h", name: "SubagentHandback", input: { message } }])
      );
    },
    write: (receiver, file, body) => {
      const f = path.join(root, ".claude", "channels", SCOPE, receiver, file);
      fs.mkdirSync(path.dirname(f), { recursive: true });
      fs.writeFileSync(f, body);
    },
    state: () => JSON.parse(fs.readFileSync(path.join(sess, "session.json"), "utf8")),
    logFile: path.join(sess, "log.jsonl"),
    log: () =>
      fs
        .readFileSync(path.join(sess, "log.jsonl"), "utf8")
        .split("\n")
        .filter(Boolean)
        .map((l) => JSON.parse(l)),
  };
}
