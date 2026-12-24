// `395`: the 387/388 sequence. @backend reports, the hook prints `STOP: manager review`; the orchestrator runs
// the review and marks it done with `plan-step "manager review" done`. That turn carries no subagent report,
// so the UserPromptSubmit hook prints nothing, and before 395 `plan-step` printed only the plan: the
// cold-review `RUN:` line (`conditionalRun`, which needs the manager review done) never reached the
// orchestrator, which took the success edge to @test. Now `plan-step ... done` prints the next action.
// The real installed scripts over a temp project, a temp HOME and a pinned session id. Nothing mocked.

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { installRuntime, findUpPluginRoot } from "../../src/core/install.js";
import { writeConfig } from "../../src/core/config.js";
import type { MaestroConfigV3 } from "../../src/core/types.js";
import { fromTemplate } from "../helpers/template.js";
import { runScript } from "../helpers/run-script.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;

vi.setConfig({ testTimeout: 60_000 });

const SESS = "sess-395-bbbb";
const COLD =
  "on-track, and `node scripts/guard-diff-check.mjs <base>..HEAD` prints cold-review (first pass only; prints skip: take the success edge)";

const agentNode = (id: string, y: number) => ({ id, type: "agent", instance: id, position: { x: 0, y } });
const link = (from: string, to: string, kind = "success", label?: string) => ({
  from,
  to,
  kind,
  ...(label ? { label } : {}),
  sourceHandle: "bottom",
  targetHandle: "top",
});

/** The Backend workflow's head as 387 and 388 ran it. */
const agents = ["backend", "test", "reviewer", "reviewer--cold-review"];
const cfg = {
  version: 3,
  agents_available: agents,
  skills_available: [],
  workflow_instances: agents.map((n) => ({ name: n, agent: n, loaded_skills: [], referenced_skills: [] })),
  workflows: [
    {
      name: "Backend",
      nodes: [
        agentNode("backend", 100),
        { id: "manager_review-1", type: "manager_review", position: { x: 0, y: 150 } },
        agentNode("test", 200),
        agentNode("reviewer", 300),
        agentNode("reviewer--cold-review", 400),
      ],
      edges: [
        link("main-session", "backend"),
        link("backend", "manager_review-1"),
        link("manager_review-1", "test"),
        link("test", "reviewer"),
        link("manager_review-1", "reviewer--cold-review", "condition", COLD),
        link("reviewer--cold-review", "test"),
      ],
    },
  ],
  rules: [],
} as unknown as MaestroConfigV3;

let tmp: string;
let home: string;
beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-395-na-")));
  home = path.join(tmp, "home");
  fs.mkdirSync(home, { recursive: true });
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

function projectScript(root: string, name: string, args: string[], input?: unknown) {
  const env: NodeJS.ProcessEnv = { ...process.env, CLAUDE_PROJECT_DIR: root, HOME: home, CLAUDE_CODE_SESSION_ID: SESS };
  const r = runScript([path.join(root, ".claude", "scripts", name), ...args], {
    encoding: "utf8",
    env,
    ...(input !== undefined ? { input: JSON.stringify(input) } : {}),
  });
  return { code: r.status ?? -1, stdout: r.stdout ?? "", stderr: r.stderr ?? "" };
}

async function recorded(): Promise<string> {
  const root = await fromTemplate("installed-395-na", path.join(tmp, "repo"), async (r) => {
    execFileSync("git", ["init", "-q"], { cwd: r });
    writeConfig(r, cfg);
    await installRuntime(
      r,
      PLUGIN_ROOT,
      path.join(path.dirname(r), "report-defaults.sqlite"),
      path.join(path.dirname(r), "project-tags.sqlite"),
      path.join(path.dirname(r), "handoff-defaults.sqlite")
    );
  });
  const set = projectScript(root, "maestro-set-session-workflow.cjs", ["Backend"]);
  expect(set.code, set.stderr).toBe(0);
  return root;
}

const lastLine = (stdout: string) => stdout.trim().split("\n").pop() ?? "";
const hookLine = (stdout: string) =>
  stdout.trim() ? lastLine(JSON.parse(stdout).hookSpecificOutput.additionalContext) : "";

async function backendReports(root: string) {
  await new Promise((r) => setTimeout(r, 5));
  const start = projectScript(root, "maestro-subagent-log.cjs", [], {
    cwd: root,
    session_id: SESS,
    hook_event_name: "SubagentStart",
    agent_type: "backend",
    agent_id: "b1",
  });
  expect(start.code, start.stderr).toBe(0);
  // Its payload for @test, so the report is judged sound.
  const payload = path.join(root, ".claude", "channels", "session-sess-395", "test", "backend.1.md");
  fs.mkdirSync(path.dirname(payload), { recursive: true });
  fs.writeFileSync(payload, "{}\n");
  return projectScript(root, "maestro-next-action.cjs", [], {
    cwd: root,
    session_id: SESS,
    hook_event_name: "UserPromptSubmit",
    prompt: '<agent-message from="b1">"verdict": "SUCCESS"\nHANDOFF: success</agent-message>',
  });
}

const RUN_LINE = `RUN: node scripts/guard-diff-check.mjs <base>..HEAD — then take the edge it names: "${COLD}" -> @reviewer--cold-review; otherwise NEXT @test`;

describe("the cold-review RUN line after the manager review (395)", () => {
  it('387/388: @backend done, then `plan-step "manager review" done` prints the RUN line', async () => {
    const root = await recorded();
    expect(hookLine((await backendReports(root)).stdout)).toMatch(/^STOP: manager review \(round 1\)/);
    // The orchestrator's own turn: no subagent report, so the UserPromptSubmit hook prints nothing.
    const quiet = projectScript(root, "maestro-next-action.cjs", [], {
      cwd: root,
      session_id: SESS,
      hook_event_name: "UserPromptSubmit",
      prompt: "on-track, carry on",
    });
    expect(quiet.stdout).toBe("");
    const done = projectScript(root, "maestro-task-status.cjs", ["plan-step", "manager review", "done"]);
    expect(done.code, done.stderr).toBe(0);
    expect(done.stdout).toContain('Maestro plan: "manager review" -> done.');
    expect(lastLine(done.stdout)).toBe(RUN_LINE);
    // `next` agrees: one computation.
    expect(lastLine(projectScript(root, "maestro-task-status.cjs", ["next"]).stdout)).toBe(RUN_LINE);
  });

  it("plan-step skipped prints the same next-action line as next, and no RUN line (no manager review ran, so its edge is not taken)", async () => {
    const root = await recorded();
    await backendReports(root);
    const skip = projectScript(root, "maestro-task-status.cjs", ["plan-step", "manager review", "skipped"]);
    expect(skip.code, skip.stderr).toBe(0);
    expect(lastLine(skip.stdout)).not.toMatch(/^RUN:/);
    expect(lastLine(skip.stdout)).toBe(lastLine(projectScript(root, "maestro-task-status.cjs", ["next"]).stdout));
  });

  it("a loop-back (`pending`) prints no action line: the report that asked for it routes", async () => {
    const root = await recorded();
    await backendReports(root);
    const r = projectScript(root, "maestro-task-status.cjs", ["plan-step", "@backend", "pending"]);
    expect(r.code, r.stderr).toBe(0);
    expect(r.stdout).not.toMatch(/^(NEXT|RUN|STOP|WAIT|ASK):/m);
  });

  it("once @reviewer--cold-review has run, `plan-step` prints the success path's next step instead", async () => {
    const root = await recorded();
    await backendReports(root);
    const log = path.join(root, ".claude", "maestro_sessions", SESS, "log.jsonl");
    fs.appendFileSync(
      log,
      JSON.stringify({
        ts: new Date(Date.now() + 1000).toISOString(),
        origin: "reviewer--cold-review",
        kind: "handoff",
        agent_id: "rc1",
        status: "success",
        label: "success",
      }) + "\n"
    );
    const done = projectScript(root, "maestro-task-status.cjs", ["plan-step", "manager review", "done"]);
    expect(lastLine(done.stdout)).toBe("NEXT: Task @test");
  });
});
