// `457`: the hand-back gate on a Docker worker's layout. The hook command is the one the launcher registers
// (`containerProjectHooks`: the main checkout's installed copy by absolute path), run through a shell as Claude
// Code runs it, with the session of a task worktree: cwd, CLAUDE_PROJECT_DIR and session.json are the
// worktree's, and the environment is the worker's. A real repo and worktree, a real install, HOME pinned.
//
// What this does not prove: that Claude Code calls a PreToolUse hook for SubagentHandback inside a container.

import { describe, it, expect, beforeAll, beforeEach, afterAll } from "vitest";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { containerProjectHooks } from "../../src/core/worker-runtime.js";
import { pinnedEnv } from "../helpers/env.js";
import { PLUGIN_ROOT } from "../helpers/protected-copy.js";
import { setupEpicRepo, type EpicRepo } from "../helpers/worker-epic-189.js";

const SID = "sess-457-docker";
const COLD = "a guard file changed: cold review";
const AGENTS = ["backend", "test", "reviewer"];

const edge = (from: string, to: string, kind: string, label?: string) => ({
  from,
  to,
  kind,
  ...(label ? { label } : {}),
});
const CONFIG = {
  version: 3,
  agents_available: AGENTS,
  skills_available: [],
  workflow_instances: AGENTS.map((a) => ({ name: a, agent: a, loaded_skills: [], referenced_skills: [] })),
  workflows: [
    {
      name: "feature",
      nodes: AGENTS.map((a, i) => ({ id: a, type: "agent", instance: a, position: { x: 0, y: 100 * (i + 1) } })),
      edges: [
        edge("main-session", "backend", "success"),
        edge("backend", "test", "success"),
        edge("test", "reviewer", "success"),
        edge("test", "backend", "condition", "tests failed"),
        edge("backend", "reviewer", "condition", COLD),
      ],
    },
  ],
  rules: [],
};

let tmp: string;
let repo: EpicRepo;
const sessDir = () => path.join(repo.wt, ".claude", "maestro_sessions", SID);
const state = () => JSON.parse(fs.readFileSync(path.join(sessDir(), "session.json"), "utf8"));

/** The registered gate commands whose matcher covers the tool, exactly as the launcher writes them. */
function gateCommands(tool: string): string[] {
  const entries = (containerProjectHooks(repo.root).PreToolUse ?? []) as {
    matcher: string;
    hooks: { command: string }[];
  }[];
  return entries
    .filter((e) => new RegExp(`^(?:${e.matcher})$`).test(tool))
    .flatMap((e) => e.hooks.map((h) => h.command))
    .filter((c) => c.includes("maestro-handback-gate"));
}

function call(command: string, message: string, tool = "SubagentHandback") {
  const r = spawnSync("sh", ["-c", command], {
    cwd: repo.wt,
    encoding: "utf8",
    env: pinnedEnv(repo.home, {
      CLAUDE_PROJECT_DIR: repo.wt,
      CLAUDE_CODE_SESSION_ID: SID,
      MAESTRO_WORKER_RUNTIME: "docker",
      MAESTRO_WORKER_HOOKS: "project",
    }),
    input: JSON.stringify({
      cwd: repo.wt,
      session_id: SID,
      hook_event_name: "PreToolUse",
      tool_name: tool,
      agent_type: "maestro:test",
      agent_id: "a1",
      tool_use_id: "h1",
      tool_input: tool === "SendMessage" ? { to: "main", message } : { message },
    }),
  });
  expect(r.status, r.stderr).toBe(0);
  return r.stdout.trim() ? JSON.parse(r.stdout).hookSpecificOutput : null;
}
const gate = (message: string, tool = "SubagentHandback") => call(gateCommands(tool)[0]!, message, tool);

describe("457: the hand-back gate on a Docker worker's layout, the real hook", () => {
  beforeAll(async () => {
    tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-457-gate-")));
    repo = await setupEpicRepo(tmp);
    for (const dir of [repo.root, repo.wt]) {
      fs.writeFileSync(path.join(dir, ".claude", "maestro.json"), JSON.stringify(CONFIG));
    }
  });
  afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));
  beforeEach(() => {
    fs.rmSync(sessDir(), { recursive: true, force: true });
    fs.mkdirSync(sessDir(), { recursive: true });
    fs.writeFileSync(
      path.join(sessDir(), "session.json"),
      JSON.stringify({ workflow: "feature", generated_instances: [], run_id: null })
    );
    fs.writeFileSync(
      path.join(sessDir(), "log.jsonl"),
      JSON.stringify({ kind: "dispatch", ts: "2099-01-01T00:00:00.000Z", agent_id: "a1", agent: "test" }) + "\n"
    );
  });

  it("is registered once for each hand-back tool, by the main checkout's absolute path", () => {
    for (const tool of ["SubagentHandback", "SendMessage"]) {
      expect(gateCommands(tool)).toEqual([
        `node '${path.join(repo.root, ".claude", "scripts", "maestro-handback-gate.cjs")}'`,
      ]);
    }
  });

  it.each(["SubagentHandback", "SendMessage"])("refuses a label no edge carries through %s", (tool) => {
    const out = gate("All green.\nverdict: SUCCESS\nHANDOFF: done", tool);
    expect(out?.permissionDecision).toBe("deny");
    for (const label of ["success", "tests failed", "blocked"]) {
      expect(out.permissionDecisionReason).toContain(`- \`HANDOFF: ${label}\``);
    }
    // The mark is in the worktree's session, never in the main checkout.
    expect(state().handback_refusals.a1).toMatchObject({ label: "done", kind: "unrouted" });
    expect(fs.existsSync(path.join(repo.root, ".claude", "maestro_sessions", SID))).toBe(false);
  });

  it("accepts a repeated prefix, and the success receiver's bare name with a SUCCESS verdict", () => {
    expect(gate("verdict: SUCCESS\nHANDOFF: HANDOFF: success")).toBeNull();
    expect(gate("verdict: SUCCESS\nHANDOFF: reviewer")).toBeNull();
    expect(gate("verdict: FAIL\nHANDOFF: HANDOFF: tests failed")).toBeNull();
    expect(state().handback_refusals).toBeUndefined();
  });

  it.each([
    ["a FAIL verdict", "verdict: FAIL\nHANDOFF: reviewer"],
    ["no verdict", "All green.\nHANDOFF: reviewer"],
    ["another word in the label", "verdict: SUCCESS\nHANDOFF: reviewer now"],
    ["an agent that is no receiver", "verdict: SUCCESS\nHANDOFF: scribe"],
  ])("refuses the bare name with %s", (_why, message) => {
    expect(gate(message)?.permissionDecision).toBe("deny");
  });

  it("the image's plugin copy stands down there, so one refusal is given", () => {
    expect(call(`node '${path.join(PLUGIN_ROOT, "scripts", "maestro-handback-gate.js")}'`, "HANDOFF: done")).toBeNull();
  });
});
