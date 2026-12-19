// `357`: the hand-back through the REAL installed hook scripts (maestro-next-action.cjs on
// UserPromptSubmit, maestro-subagent-log.cjs, maestro-task-status.cjs, maestro-set-session-workflow.cjs)
// against temp projects, a temp HOME and a pinned session id per spawn. The p035 fixture is a
// RECONSTRUCTED task-notification (the original note was missing). Nothing mocked.

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { installRuntime, findUpPluginRoot } from "../../src/core/install.js";
import { writeConfig } from "../../src/core/config.js";
import { currentReviewStop } from "../../src/core/human-review-gate.js";
import type { MaestroConfigV3, SessionPlan } from "../../src/core/types.js";
import { fromTemplate } from "../helpers/template.js";
import { runScript } from "../helpers/run-script.js";
import { p035TaskNotification } from "./fixtures/p035-task-notification.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;

vi.setConfig({ testTimeout: 60_000 });

const SESS = "sess-357-hooks-aaaa";
const SCOPE = "session-sess-357"; // channelScopeOf(cwd, session id): "session-" + the id's first two parts
const PARTIAL = "PARTIAL: a test file or test run the backend could not write or make";
const REVIEW_NEXT = "NEXT: Task @test";

const agentNode = (id: string, y: number) => ({ id, type: "agent", instance: id, position: { x: 0, y } });
const success = (from: string, to: string) => ({
  from,
  to,
  kind: "success",
  sourceHandle: "bottom",
  targetHandle: "top",
});
const condition = (from: string, to: string, label: string) => ({
  from,
  to,
  kind: "condition",
  label,
  sourceHandle: "right",
  targetHandle: "top",
});
const reviewNodes = () => [
  agentNode("backend", 100),
  { id: "manager_review-1", type: "manager_review", position: { x: 0, y: 150 } },
  agentNode("test", 200),
  { id: "human_review-1", type: "human_review", position: { x: 0, y: 250 } },
  agentNode("scribe", 300),
];
const reviewEdges = () => [
  success("main-session", "backend"),
  success("backend", "manager_review-1"),
  success("manager_review-1", "test"),
  success("test", "human_review-1"),
  success("human_review-1", "scribe"),
];

const instances = (names: string[]) =>
  names.map((n) => ({ name: n, agent: n, loaded_skills: [], referenced_skills: [] }));

/** feature: the review path plus a loop-back; fwd: a forward PARTIAL edge over the manager review;
 *  partial: a forward PARTIAL edge over a plain (non-review) step. */
const cfg = {
  version: 3,
  agents_available: ["backend", "test", "scribe"],
  skills_available: [],
  workflow_instances: instances(["backend", "test", "scribe"]),
  workflows: [
    {
      name: "feature",
      nodes: reviewNodes(),
      edges: [...reviewEdges(), condition("test", "backend", "tests failed")],
    },
    {
      name: "fwd",
      nodes: reviewNodes(),
      edges: [...reviewEdges(), condition("backend", "test", "PARTIAL: rerun the tests")],
    },
    {
      name: "partial",
      nodes: [agentNode("backend", 100), agentNode("test", 200), agentNode("scribe", 300)],
      edges: [
        success("main-session", "backend"),
        success("backend", "test"),
        success("test", "scribe"),
        condition("backend", "scribe", PARTIAL),
      ],
    },
  ],
  rules: [],
} as unknown as MaestroConfigV3;

let tmp: string;
let home: string;
beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-357-hooks-")));
  home = path.join(tmp, "home");
  fs.mkdirSync(home, { recursive: true });
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

/** A hook script spawn: HOME and the session id are pinned for this spawn, never inherited. */
function projectScript(root: string, name: string, args: string[], input?: unknown) {
  const env: NodeJS.ProcessEnv = { ...process.env, CLAUDE_PROJECT_DIR: root, HOME: home, CLAUDE_CODE_SESSION_ID: SESS };
  const r = runScript([path.join(root, ".claude", "scripts", name), ...args], {
    encoding: "utf8",
    env,
    ...(input !== undefined ? { input: JSON.stringify(input) } : {}),
  });
  return { code: r.status ?? -1, stdout: r.stdout ?? "", stderr: r.stderr ?? "" };
}

const sessionDir = (root: string) => path.join(root, ".claude", "maestro_sessions", SESS);
const readState = (root: string) => {
  const f = path.join(sessionDir(root), "session.json");
  return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : {};
};
const plan = (root: string): SessionPlan => readState(root).plan;
const statusOf = (root: string, label: string) => plan(root).steps.filter((s) => s.label === label)[0]?.status;
const issuesOf = (root: string) => readState(root).handoff_issues;

async function recordedWith(c: MaestroConfigV3, workflow: string): Promise<string> {
  const root = await fromTemplate(`installed-357-${workflow}`, path.join(tmp, "repo"), async (r) => {
    execFileSync("git", ["init", "-q"], { cwd: r });
    writeConfig(r, c);
    await installRuntime(
      r,
      PLUGIN_ROOT,
      path.join(path.dirname(r), "report-defaults.sqlite"),
      path.join(path.dirname(r), "project-tags.sqlite"),
      path.join(path.dirname(r), "handoff-defaults.sqlite")
    );
  });
  const rec = projectScript(root, "maestro-set-session-workflow.cjs", [workflow]);
  expect(rec.code, rec.stderr).toBe(0);
  return root;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function start(root: string, agent: string, id: string) {
  await sleep(5);
  const r = projectScript(root, "maestro-subagent-log.cjs", [], {
    cwd: root,
    session_id: SESS,
    hook_event_name: "SubagentStart",
    agent_type: agent,
    agent_id: id,
  });
  expect(r.code, r.stderr).toBe(0);
  for (const receiver of ["backend", "test", "scribe"]) {
    if (receiver === agent) continue;
    const f = path.join(root, ".claude", "channels", SCOPE, receiver, `${agent}.1.md`);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, "{}\n");
  }
}

/** The UserPromptSubmit hook with a background task-notification as the prompt (the real shape). */
const notify = (root: string, prompt: string) =>
  projectScript(root, "maestro-next-action.cjs", [], {
    cwd: root,
    session_id: SESS,
    hook_event_name: "UserPromptSubmit",
    prompt,
  });
const actionLine = (r: { stdout: string }): string => {
  if (!r.stdout.trim()) return "";
  const ctx: string = JSON.parse(r.stdout).hookSpecificOutput.additionalContext;
  return ctx.trim().split("\n").pop() ?? "";
};
const nextLine = (root: string) => {
  const n = projectScript(root, "maestro-task-status.cjs", ["next"]);
  return n.stdout.trim().split("\n").pop() ?? "";
};

describe("357: a task-notification hand-back routes on its own HANDOFF label", () => {
  it("success</result>: routes on success (was NO ROUTE), no handoff issue recorded", async () => {
    const root = await recordedWith(cfg, "feature");
    await start(root, "backend", "b1");
    const r = notify(root, p035TaskNotification("b1", "success"));
    expect(r.code, r.stderr).toBe(0);
    expect(statusOf(root, "@backend")).toBe("done");
    expect(issuesOf(root)).toBeUndefined();
    expect(actionLine(r)).toMatch(/^STOP: manager review \(round 1\)/);
  });

  it("the summary's quoted HANDOFF line (tests failed) is never the hand-back: no loop-back", async () => {
    const root = await recordedWith(cfg, "feature");
    await start(root, "backend", "b1");
    notify(root, p035TaskNotification("b1", "success"));
    expect(statusOf(root, "@test")).toBe("pending");
    expect(plan(root).loopbacks ?? 0).toBe(0);
  });

  it("PARTIAL: ...</result>: routes on the exact condition label (was a near-miss), no near-miss or issue", async () => {
    const root = await recordedWith(cfg, "partial");
    await start(root, "backend", "b1");
    const r = notify(root, p035TaskNotification("b1", PARTIAL));
    expect(r.code, r.stderr).toBe(0);
    expect(statusOf(root, "@backend")).toBe("done");
    expect(issuesOf(root)).toBeUndefined();
    expect(actionLine(r)).toMatch(/^NEXT: Task @scribe; skips: @test$/);
  });

  it("a report whose result has no HANDOFF but whose summary quotes one is not settled", async () => {
    const root = await recordedWith(cfg, "partial");
    await start(root, "backend", "b1");
    const n =
      "<task-notification><task-id>b1</task-id><summary>an earlier run ended HANDOFF: " +
      PARTIAL +
      "</summary><result>Done, but no hand-back line here.</result></task-notification>";
    const r = notify(root, n);
    expect(statusOf(root, "@backend")).not.toBe("done");
    expect(actionLine(r)).not.toMatch(/^NEXT: Task @scribe/);
  });

  it("a summary with a literal <result> text does not make the summary's HANDOFF line win", async () => {
    const root = await recordedWith(cfg, "feature");
    await start(root, "backend", "b1");
    const n =
      "<task-notification><task-id>b1</task-id><summary>see <result>HANDOFF: tests failed</summary>" +
      "<result>Done.\nHANDOFF: success</result></task-notification>";
    const r = notify(root, n);
    expect(statusOf(root, "@backend")).toBe("done");
    expect(actionLine(r)).toMatch(/^STOP: manager review \(round 1\)/);
  });

  it("a HANDOFF line only in the summary (no result element) is never the hand-back", async () => {
    const root = await recordedWith(cfg, "feature");
    await start(root, "backend", "b1");
    notify(root, "<task-notification><task-id>b1</task-id><summary>HANDOFF: success</summary></task-notification>");
    expect(statusOf(root, "@backend")).not.toBe("done");
  });
});

describe("357 Part 2: a forward edge over an unfinished review stop routes to the stop first", () => {
  it("backend -> test (PARTIAL) over the manager review: STOP first, the printed stop is the gate's stop, no skips naming a review", async () => {
    const root = await recordedWith(cfg, "fwd");
    await start(root, "backend", "b1");
    const r = notify(root, p035TaskNotification("b1", "PARTIAL: rerun the tests"));
    const line = actionLine(r);
    expect(line).toMatch(
      /^STOP: manager review \(round 1\) — run the review stop \(node \.claude\/scripts\/maestro-task-status\.cjs stop manager-review\), then plan-step "manager review" done/
    );
    expect(line).not.toMatch(/skips:.*review/);
    expect(currentReviewStop(plan(root))?.label).toBe("manager review");
  });

  it("once the manager review is marked done, the next action is the edge target with no skips line", async () => {
    const root = await recordedWith(cfg, "fwd");
    await start(root, "backend", "b1");
    notify(root, p035TaskNotification("b1", "PARTIAL: rerun the tests"));
    projectScript(root, "maestro-task-status.cjs", ["plan-step", "manager review", "done"]);
    expect(nextLine(root)).toBe(REVIEW_NEXT);
    expect(currentReviewStop(plan(root))).toBeNull();
  });

  it("the loop-back (test -> backend, tests failed) is unchanged by the forward rule", async () => {
    const root = await recordedWith(cfg, "feature");
    await start(root, "backend", "b1");
    notify(root, p035TaskNotification("b1", "success"));
    projectScript(root, "maestro-task-status.cjs", ["plan-step", "manager review", "done"]);
    await start(root, "test", "c1");
    const r = notify(root, p035TaskNotification("c1", "tests failed"));
    expect(statusOf(root, "@backend")).toBe("pending");
    expect(actionLine(r)).toMatch(/^NEXT: Task @backend/);
    expect(actionLine(r)).not.toMatch(/skips:.*review/);
  });
});
