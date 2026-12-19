// `348`: after each hand-back the orchestrator's next action comes from code. Through the REAL installed
// scripts (maestro-next-action.cjs on UserPromptSubmit, maestro-subagent-log.cjs on SubagentStart /
// SubagentStop, maestro-task-status.cjs, maestro-set-session-workflow.cjs) against temp projects, a temp
// HOME and a pinned session id. Nothing mocked.

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { installRuntime, findUpPluginRoot } from "../../src/core/install.js";
import { writeConfig } from "../../src/core/config.js";
import { currentReviewStop } from "../../src/core/human-review-gate.js";
import { mergeSettledWrite, parseReportEnvelopes } from "../../src/core/next-action.js";
import {
  advancePlan,
  buildPlan,
  firstUnfinished,
  planForWorkflow,
  renderPlan,
  resetFrom,
  setPlanStep,
  unfinishedSteps,
} from "../../src/core/plan.js";
import type { MaestroConfigV3, SessionPlan } from "../../src/core/types.js";
import { fromTemplate } from "../helpers/template.js";
import { runScript } from "../helpers/run-script.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;

vi.setConfig({ testTimeout: 60_000 });

const SESS = "sess-348-aaaa";
const SCOPE = "session-sess-348";

const agentNode = (id: string, y: number) => ({ id, type: "agent", instance: id, position: { x: 0, y } });
const success = (from: string, to: string) => ({
  from,
  to,
  kind: "success",
  sourceHandle: "bottom",
  targetHandle: "top",
});

const cfg = {
  version: 3,
  agents_available: ["backend", "test", "scribe"],
  skills_available: [],
  workflow_instances: ["backend", "test", "scribe"].map((n) => ({
    name: n,
    agent: n,
    loaded_skills: [],
    referenced_skills: [],
  })),
  workflows: [
    {
      name: "feature",
      nodes: [
        agentNode("backend", 100),
        { id: "manager_review-1", type: "manager_review", position: { x: 0, y: 150 } },
        agentNode("test", 200),
        { id: "human_review-1", type: "human_review", position: { x: 0, y: 250 } },
        agentNode("scribe", 300),
      ],
      edges: [
        success("main-session", "backend"),
        success("backend", "manager_review-1"),
        success("manager_review-1", "test"),
        success("test", "human_review-1"),
        success("human_review-1", "scribe"),
        {
          from: "test",
          to: "backend",
          kind: "condition",
          label: "tests failed",
          sourceHandle: "right",
          targetHandle: "top",
        },
      ],
    },
  ],
  rules: [],
} as unknown as MaestroConfigV3;

let tmp: string;
let home: string;
beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-348-")));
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

const sessionDir = (root: string) => path.join(root, ".claude", "maestro_sessions", SESS);
const readState = (root: string) => {
  const f = path.join(sessionDir(root), "session.json");
  return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : {};
};
const writeState = (root: string, s: unknown) =>
  fs.writeFileSync(path.join(sessionDir(root), "session.json"), JSON.stringify(s, null, 2));
const plan = (root: string): SessionPlan => readState(root).plan;
const statusOf = (root: string, label: string) => plan(root).steps.filter((s) => s.label === label)[0]?.status;

async function installed(): Promise<string> {
  return fromTemplate("installed-348", path.join(tmp, "repo"), async (root) => {
    execFileSync("git", ["init", "-q"], { cwd: root });
    writeConfig(root, cfg);
    await installRuntime(
      root,
      PLUGIN_ROOT,
      path.join(path.dirname(root), "report-defaults.sqlite"),
      path.join(path.dirname(root), "project-tags.sqlite"),
      path.join(path.dirname(root), "handoff-defaults.sqlite")
    );
  });
}

async function recorded(): Promise<string> {
  const root = await installed();
  const r = projectScript(root, "maestro-set-session-workflow.cjs", ["feature"]);
  expect(r.code, r.stderr).toBe(0);
  return root;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function start(root: string, agent: string, id: string) {
  await sleep(5); // each dispatch gets its own millisecond: the run key's second half
  const r = projectScript(root, "maestro-subagent-log.cjs", [], {
    cwd: root,
    session_id: SESS,
    hook_event_name: "SubagentStart",
    agent_type: agent,
    agent_id: id,
  });
  expect(r.code, r.stderr).toBe(0);
  // The payload every route out of this agent may expect, written during this run, in the round this
  // stretch was given (`361`: a resume's `write:` round, recorded in `payload_rounds`; else round 1).
  const round = (readState(root).payload_rounds as Record<string, number> | undefined)?.[id] ?? 1;
  for (const receiver of ["backend", "test", "scribe"]) {
    if (receiver === agent) continue;
    const f = path.join(root, ".claude", "channels", SCOPE, receiver, `${agent}.${round}.md`);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, "{}\n");
  }
}

const stop = (root: string, agent: string, id: string, message: string) =>
  projectScript(root, "maestro-subagent-log.cjs", [], {
    cwd: root,
    session_id: SESS,
    hook_event_name: "SubagentStop",
    agent_type: agent,
    agent_id: id,
    last_assistant_message: message,
  });

const report = (root: string, id: string, message: string) =>
  projectScript(root, "maestro-next-action.cjs", [], {
    cwd: root,
    session_id: SESS,
    hook_event_name: "UserPromptSubmit",
    prompt: `<agent-message from="${id}">${message}</agent-message>`,
  });

const actionLine = (r: { stdout: string }): string => {
  if (!r.stdout.trim()) return "";
  return JSON.parse(r.stdout).hookSpecificOutput.additionalContext.split("\n").pop();
};

const OK = '"verdict": "SUCCESS"\nHANDOFF: success';
const FAILED = '"verdict": "FAIL"\nHANDOFF: tests failed';

describe("the plan is recorded with the workflow (348)", () => {
  it("records the success path, keeps it on the same workflow, refuses an unknown name", async () => {
    const root = await recorded();
    expect(plan(root).steps.map((s) => s.label)).toEqual([
      "@backend",
      "manager review",
      "@test",
      "human review",
      "@scribe",
    ]);
    projectScript(root, "maestro-task-status.cjs", ["plan-step", "@backend", "done"]);
    const again = projectScript(root, "maestro-set-session-workflow.cjs", ["feature"]);
    expect(again.stdout).toContain("Maestro plan: kept");
    expect(statusOf(root, "@backend")).toBe("done");
    const bad = projectScript(root, "maestro-set-session-workflow.cjs", ["featur"]);
    expect(bad.code).toBe(1);
    expect(bad.stderr).toContain('no workflow named "featur"');
    expect(readState(root).workflow).toBe("feature");
  });
});

describe("a report advances the plan once per RUN (348)", () => {
  it("one agent id reporting twice (a resume) advances twice", async () => {
    const root = await recorded();
    await start(root, "backend", "b1");
    expect(actionLine(report(root, "b1", OK))).toMatch(/^STOP: manager review \(round 1\)/);
    stop(root, "backend", "b1", OK);
    expect(statusOf(root, "@backend")).toBe("done");
    projectScript(root, "maestro-task-status.cjs", ["plan-step", "manager review", "done"]);
    await start(root, "test", "t1");
    stop(root, "test", "t1", FAILED);
    expect(actionLine(report(root, "t1", FAILED))).toMatch(/^NEXT: SendMessage b1 \(resume @backend\)/);
    expect(statusOf(root, "@backend")).toBe("pending");
    // The same agent id, resumed: a new run, so its report advances the plan again.
    await start(root, "backend", "b1");
    const second = actionLine(report(root, "b1", OK));
    expect(statusOf(root, "@backend")).toBe("done");
    expect(second).toMatch(/^NEXT: SendMessage t1 \(resume @test\)/);
    // The same report delivered again for the same run changes nothing and prints nothing.
    expect(report(root, "b1", OK).stdout).toBe("");
    expect(Object.keys(readState(root).settled_runs ?? {})).toHaveLength(3);
  });

  it.each([
    ["report first, then the stop hook", true],
    ["the stop hook first, then the report", false],
  ])("one loop-back is counted once: %s", async (_name, reportFirst) => {
    const root = await recorded();
    await start(root, "backend", "b1");
    report(root, "b1", OK);
    stop(root, "backend", "b1", OK);
    projectScript(root, "maestro-task-status.cjs", ["plan-step", "manager review", "done"]);
    await start(root, "test", "t1");
    if (reportFirst) {
      report(root, "t1", FAILED);
      stop(root, "test", "t1", FAILED);
    } else {
      stop(root, "test", "t1", FAILED);
      report(root, "t1", FAILED);
    }
    expect(plan(root).loopbacks).toBe(1);
    // `next` sees the same log and does not apply it again.
    const n = projectScript(root, "maestro-task-status.cjs", ["next"]);
    expect(n.code, n.stderr).toBe(0);
    expect(plan(root).loopbacks).toBe(1);
    expect(n.stdout.trim().split("\n").pop()).toMatch(/^NEXT: SendMessage b1 \(resume @backend\)/);
  });

  it("`next` settles a run no report reached, once", async () => {
    const root = await recorded();
    await start(root, "backend", "b1");
    stop(root, "backend", "b1", OK);
    const n = projectScript(root, "maestro-task-status.cjs", ["next"]);
    expect(n.stdout).toContain("Maestro next: @backend done.");
    expect(n.stdout.trim().split("\n").pop()).toMatch(/^STOP: manager review/);
    projectScript(root, "maestro-task-status.cjs", ["next"]);
    expect(Object.keys(readState(root).settled_runs ?? {})).toHaveLength(1);
  });
});

describe("the stop hook writes nothing for a settled run (348)", () => {
  it("a hook-settled run leaves no interim or missing record from the stop hook", async () => {
    const root = await recorded();
    await start(root, "backend", "b1");
    expect(actionLine(report(root, "b1", OK))).toMatch(/^STOP:/);
    // The stop that follows carries no HANDOFF line (the hand-back was in a tool call it could not see).
    const s = stop(root, "backend", "b1", "Handed back.");
    expect(s.code, s.stderr).toBe(0);
    expect(s.stdout).not.toContain("systemMessage");
    const st = readState(root);
    expect(st.pending_interim?.b1).toBeUndefined();
    expect(st.handoff_issues ?? []).toEqual([]);
    // the stop is still logged
    const log = fs.readFileSync(path.join(sessionDir(root), "log.jsonl"), "utf8");
    expect(log).toContain('"kind":"handoff"');
  });
});

describe("review stops are never marked by a hook (348)", () => {
  it("no hook path marks a manager or human review step done", async () => {
    const root = await recorded();
    for (const [agent, id] of [
      ["backend", "b1"],
      ["test", "t1"],
      ["scribe", "s1"],
    ] as const) {
      await start(root, agent, id);
      report(root, id, OK);
      stop(root, agent, id, OK);
    }
    projectScript(root, "maestro-task-status.cjs", ["next"]);
    expect(statusOf(root, "manager review")).toBe("pending");
    expect(statusOf(root, "human review")).toBe("pending");
    const n = projectScript(root, "maestro-task-status.cjs", ["next"]);
    expect(n.stdout.trim().split("\n").pop()).toMatch(/^STOP: manager review/);
  });

  it("a passed manager review survives a hook-driven reset", async () => {
    const root = await recorded();
    await start(root, "backend", "b1");
    report(root, "b1", OK);
    projectScript(root, "maestro-task-status.cjs", ["plan-step", "manager review", "done"]);
    await start(root, "test", "t1");
    report(root, "t1", FAILED);
    expect(statusOf(root, "@backend")).toBe("pending");
    expect(statusOf(root, "manager review")).toBe("done");
    expect(statusOf(root, "@test")).toBe("pending");
    expect(plan(root).loopbacks).toBe(1);
  });

  it("a skipped step before a human review keeps that stop current", async () => {
    const root = await recorded();
    await start(root, "backend", "b1");
    report(root, "b1", OK);
    projectScript(root, "maestro-task-status.cjs", ["plan-step", "manager review", "done"]);
    const sk = projectScript(root, "maestro-task-status.cjs", ["plan-step", "@test", "skipped"]);
    expect(sk.code, sk.stderr).toBe(0);
    expect(currentReviewStop(plan(root))).toMatchObject({ label: "human review" });
    const n = projectScript(root, "maestro-task-status.cjs", ["next"]);
    expect(n.stdout).toContain("[-] @test (skipped)");
    expect(n.stdout.trim().split("\n").pop()).toMatch(/^STOP: human review \(round 2\)/);
  });
});

describe("what the hook reads and ignores (348)", () => {
  it("prints nothing for an id with no dispatch entry, or a prompt with no report", async () => {
    const root = await recorded();
    expect(report(root, "nobody", OK).stdout).toBe("");
    const plain = projectScript(root, "maestro-next-action.cjs", [], {
      cwd: root,
      session_id: SESS,
      hook_event_name: "UserPromptSubmit",
      prompt: "HANDOFF: success",
    });
    expect(plain.stdout).toBe("");
    expect(statusOf(root, "@backend")).toBe("pending");
  });

  it("a complete report with no HANDOFF line settles nothing", async () => {
    const root = await recorded();
    await start(root, "backend", "b1");
    expect(report(root, "b1", "still working").stdout).toBe("");
    expect(readState(root).settled_runs).toBeUndefined();
  });

  it("NO PLAN names the plan command when the plan is gone", async () => {
    const root = await recorded();
    const st = readState(root);
    delete st.plan;
    writeState(root, st);
    await start(root, "backend", "b1");
    expect(actionLine(report(root, "b1", OK))).toBe(
      'NO PLAN: run maestro-task-status.cjs plan "@backend" "manager review" "@test" "human review" "@scribe"'
    );
  });

  it("reads both envelopes, rejects other shapes, and flags a cut text", () => {
    expect(
      parseReportEnvelopes(
        '<agent-message from="a1">x\nHANDOFF: success</agent-message> <task-notification><task-id>t-2</task-id>done</task-notification>'
      ).map((e) => [e.agentId, e.cut])
    ).toEqual([
      ["a1", false],
      ["t-2", false],
    ]);
    expect(parseReportEnvelopes('<agent-message from="a b">x</agent-message>')).toEqual([]);
    expect(parseReportEnvelopes("<agent-message from=a1>x</agent-message>")).toEqual([]);
    expect(parseReportEnvelopes('<agent-message from="a1">x [truncated]</agent-message>')[0].cut).toBe(true);
    expect(parseReportEnvelopes('<agent-message from="a1">x')[0].cut).toBe(true);
  });
});

describe("cold review round 1 (348)", () => {
  it("an envelope quoted inside another report is not read as a report", () => {
    const nested =
      '<agent-message from="A">quoting: <task-notification><task-id>B</task-id>HANDOFF: tests failed</task-notification>' +
      ' and <agent-message from="C">HANDOFF: success</agent-message> HANDOFF: success</agent-message>';
    // The inner agent-message's close ends A's text early, but nothing that starts inside A's span counts.
    expect(parseReportEnvelopes(nested).map((e) => e.agentId)).toEqual(["A"]);
    expect(
      parseReportEnvelopes(
        '<task-notification><task-id>t1</task-id><result><agent-message from="X">HANDOFF: success</agent-message></result></task-notification>'
      ).map((e) => e.agentId)
    ).toEqual(["t1"]);
    // An envelope with an unusable id still frames its body: what it quotes is not a report either.
    expect(
      parseReportEnvelopes(
        '<agent-message from="a b"><task-notification><task-id>B</task-id>x</task-notification></agent-message>'
      )
    ).toEqual([]);
    // One report per agent id.
    expect(
      parseReportEnvelopes(
        '<agent-message from="A">HANDOFF: success</agent-message><agent-message from="A">HANDOFF: x</agent-message>'
      ).length
    ).toBe(1);
  });

  it("a report quoting another agent's envelope settles only its own run; the other's real report still settles", async () => {
    const root = await recorded();
    await start(root, "backend", "b1");
    await start(root, "test", "t1");
    const quoted = `see <task-notification><task-id>t1</task-id>${FAILED}</task-notification>\n${OK}`;
    report(root, "b1", quoted);
    const keys = Object.keys(readState(root).settled_runs ?? {});
    expect(keys.some((k) => k.startsWith("b1@"))).toBe(true);
    expect(keys.some((k) => k.startsWith("t1@"))).toBe(false);
    expect(plan(root).loopbacks ?? 0).toBe(0);
    projectScript(root, "maestro-task-status.cjs", ["plan-step", "manager review", "done"]);
    report(root, "t1", OK);
    expect(Object.keys(readState(root).settled_runs).some((k) => k.startsWith("t1@"))).toBe(true);
    expect(statusOf(root, "@test")).toBe("done");
  });

  it("the write-back keeps what the stop hook wrote meanwhile for another agent", () => {
    const interim = (id: string) => ({ agent: "backend", agent_id: id, ts: "2026-01-01T00:00:00.000Z" });
    const before = {
      workflow: "feature",
      plan: buildPlan(["@backend", "@test"], "2026-01-01T00:00:00.000Z"),
      pending_interim: { b1: interim("b1") },
    };
    // This hook settled b1: its interim marker is gone, its run key added, its step done.
    const after = {
      ...before,
      plan: (setPlanStep(before.plan, "@backend", "done", "2026-01-01T00:00:01.000Z") as { plan: SessionPlan }).plan,
      pending_interim: undefined,
      settled_runs: { "b1@1": "2026-01-01T00:00:01.000Z" },
    };
    const otherIssue = { agent: "test", agent_id: "t1", kind: "missing", message: "no HANDOFF", ts: "x" };
    const sameRunIssue = { agent: "backend", agent_id: "b1", kind: "unknown_route", message: "late", ts: "y" };
    // Meanwhile the SubagentStop hook wrote t1's interim and issue, and (racing) one for b1's run.
    const fresh = {
      ...before,
      pending_interim: { b1: interim("b1"), t1: interim("t1") },
      handoff_issues: [otherIssue, sameRunIssue],
      run_id: "r-1",
    };
    const merged = mergeSettledWrite(fresh as never, before as never, after as never, ["b1"]) as Record<string, any>;
    expect(merged.pending_interim).toEqual({ t1: interim("t1") });
    expect(merged.handoff_issues).toEqual([otherIssue]);
    expect(merged.settled_runs).toEqual({ "b1@1": "2026-01-01T00:00:01.000Z" });
    expect(merged.plan.steps[0].status).toBe("done");
    expect(merged.run_id).toBe("r-1");
  });
});

describe("plan core (348)", () => {
  const now = "2026-01-01T00:00:00.000Z";
  const inst = cfg.workflow_instances;
  it("343: a mark-task-done step is never built into a plan, and one left in an older plan never blocks or is next", () => {
    const wf = {
      name: "with-done",
      nodes: [
        agentNode("backend", 100),
        { id: "mark_task_done-1", type: "mark_task_done", position: { x: 0, y: 200 } },
      ],
      edges: [success("main-session", "backend"), success("backend", "mark_task_done-1")],
    } as unknown as MaestroConfigV3["workflows"][number];
    expect(planForWorkflow(wf, inst, now).steps.some((s) => /mark.task.done/i.test(s.label))).toBe(false);
    let old = buildPlan(["@backend", "Mark Task Done"], now);
    old = (setPlanStep(old, "@backend", "done", now) as { plan: SessionPlan }).plan;
    expect(firstUnfinished(old)).toBe(-1);
    expect(unfinishedSteps(old)).toEqual([]);
    expect(renderPlan(old)).not.toContain("<- next");
  });
  it("a skipped step counts as finished; resetFrom keeps a passed manager review", () => {
    let p = buildPlan(["@backend", "manager review", "@test", "human review"], now);
    p = (setPlanStep(p, "@backend", "done", now) as { plan: SessionPlan }).plan;
    p = (setPlanStep(p, "manager review", "done", now) as { plan: SessionPlan }).plan;
    p = (setPlanStep(p, "@test", "skipped", now) as { plan: SessionPlan }).plan;
    expect(currentReviewStop(p)).toMatchObject({ label: "human review" });
    const r = resetFrom(p, 0, now);
    expect(r.steps.map((s) => s.status)).toEqual(["pending", "done", "pending", "pending"]);
    expect(r.loopbacks).toBe(1);
  });
  it("two planned steps of one agent type are a mismatch, never a guess", () => {
    const p = buildPlan(["@backend", "@test", "@backend"], now);
    expect(advancePlan(p, { agentType: "backend", instances: inst, route: { kind: "success" } }, now)).toEqual({
      kind: "mismatch",
      candidates: ["@backend", "@backend"],
    });
  });
});
