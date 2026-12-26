// `401`: a hand-back from a workflow agent with no planned step (`@refactor`, `@backend` on the Tests
// workflow, a cold reviewer) follows its route back to the plan, from where the plan stands. The core is
// tested in-process (settleHandback + nextAction); the hook, `next` and the stop hook run through the REAL
// installed scripts against a temp project, a temp HOME and a pinned session id. Nothing mocked.

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { installRuntime, findUpPluginRoot } from "../../src/core/install.js";
import { writeConfig } from "../../src/core/config.js";
import { nextAction, settleHandback } from "../../src/core/next-action.js";
import { advanceOffPlan, buildPlan, planForWorkflow, rerecordPlan, setPlanStep } from "../../src/core/plan.js";
import type { MaestroConfigV3, MaestroSession, SessionPlan } from "../../src/core/types.js";
import { fromTemplate } from "../helpers/template.js";
import { runScript } from "../helpers/run-script.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;

vi.setConfig({ testTimeout: 60_000 });

const agentNode = (id: string, y: number) => ({ id, type: "agent", instance: id, position: { x: 0, y } });
const link = (from: string, to: string, label?: string) => ({
  from,
  to,
  kind: label ? "condition" : "success",
  ...(label ? { label } : {}),
  sourceHandle: "bottom",
  targetHandle: "top",
});

// The edge labels of this repo's own Tests and Backend workflows.
const T_FAIL_BACKEND = "FAIL: a simple backend code fix found while testing";
const T_FAIL_REFACTOR = "FAIL: a finding big enough to delegate to the refactor agent";
const T_FIXED = "backend fix applied; re-run the tests";
const T_REFACTOR_BACKEND = "finding requires backend code changes";
const B_FAIL_REFACTOR = "FAIL: code pattern violation or code redundancy";
const B_REFACTOR_SCRIBE = "finding is a recurring pattern an agent should know going forward";
const B_COLD_FAIL = "FAIL: blocking finding in guard, approval or hook code (cold review)";
const COLD =
  "on-track, and `node scripts/guard-diff-check.mjs <base>..HEAD` prints cold-review (first pass only; prints skip: take the success edge)";

const agents = ["backend", "test", "reviewer", "scribe", "refactor", "reviewer--cold-review"];
const cfg = {
  version: 3,
  agents_available: agents,
  skills_available: [],
  workflow_instances: agents.map((n) => ({ name: n, agent: n, loaded_skills: [], referenced_skills: [] })),
  workflows: [
    {
      name: "Tests",
      nodes: ["test", "reviewer", "scribe", "refactor", "backend"].map((n, k) => agentNode(n, 100 * k)),
      edges: [
        link("main-session", "test"),
        link("test", "reviewer"),
        link("reviewer", "scribe"),
        link("reviewer", "refactor", T_FAIL_REFACTOR),
        link("reviewer", "backend", T_FAIL_BACKEND),
        link("refactor", "backend", T_REFACTOR_BACKEND),
        link("backend", "test", T_FIXED),
      ],
    },
    {
      name: "Backend",
      nodes: [
        agentNode("backend", 100),
        { id: "manager_review-1", type: "manager_review", position: { x: 0, y: 150 } },
        agentNode("test", 200),
        agentNode("reviewer", 300),
        agentNode("scribe", 400),
        agentNode("refactor", 500),
        agentNode("reviewer--cold-review", 600),
      ],
      edges: [
        link("main-session", "backend"),
        link("backend", "manager_review-1"),
        link("manager_review-1", "test"),
        link("test", "reviewer"),
        link("reviewer", "scribe"),
        link("reviewer", "refactor", B_FAIL_REFACTOR),
        link("refactor", "scribe", B_REFACTOR_SCRIBE),
        link("manager_review-1", "reviewer--cold-review", COLD),
        link("reviewer--cold-review", "test"),
        link("reviewer--cold-review", "backend", B_COLD_FAIL),
      ],
    },
  ],
  rules: [],
} as unknown as MaestroConfigV3;

const NOW = "2026-01-01T00:00:00.000Z";
const at = (s: number) => new Date(Date.parse(NOW) + s * 1000).toISOString();
const OK = '"verdict": "SUCCESS"\nHANDOFF: success';
const fail = (label: string) => `"verdict": "FAIL"\nHANDOFF: ${label}`;
const handoff = (label: string) => `HANDOFF: ${label}`;

// ---- in-process ---------------------------------------------------------------------------------------

/** A session on workflow `name`, its plan with `done` labels marked, and a log to append to. */
function session(name: string, done: string[] = []) {
  const wf = cfg.workflows.find((w) => w.name === name)!;
  let plan = planForWorkflow(wf, cfg.workflow_instances, NOW);
  for (const l of done) plan = (setPlanStep(plan, l, "done", NOW) as { plan: SessionPlan }).plan;
  const s = { state: { workflow: name, plan } as unknown as MaestroSession, lines: [] as unknown[], clock: 1 };
  return s;
}

type Sess = ReturnType<typeof session>;

function dispatch(s: Sess, agent: string, id: string) {
  s.lines.push({ ts: at(s.clock++), kind: "dispatch", agent, agent_id: id });
}

/** One report of `id`: logged as its handoff, settled, then the next action read. */
function report(s: Sess, agent: string, id: string, message: string) {
  const start = Date.parse(at(s.clock - 1));
  s.lines.push({ ts: at(s.clock++), kind: "handoff", origin: agent, agent_id: id, output: message });
  const r = settleHandback({
    cfg,
    state: s.state,
    agentId: id,
    agentType: agent,
    runStart: start,
    message,
    issue: null,
    nowIso: at(s.clock),
  });
  if (r.settled) s.state = r.state;
  return { r, line: next(s, id) };
}

const next = (s: Sess, reporterId: string | null = null) =>
  nextAction({ projectDir: "/nonexistent", cfg, state: s.state, lines: s.lines, scope: null, runId: null, reporterId })
    .line;
const planOfS = (s: Sess) => s.state.plan as SessionPlan;
const status = (s: Sess, label: string) => planOfS(s).steps.find((x) => x.label === label)?.status;

describe("an agent with no planned step follows its route back to the plan (401, in-process)", () => {
  it("399 on Tests: @reviewer FAIL to @backend, then @backend's edge to @test resets from @test", () => {
    const s = session("Tests");
    dispatch(s, "test", "t1");
    expect(report(s, "test", "t1", OK).line).toMatch(/^NEXT: Task @reviewer/);
    dispatch(s, "reviewer", "r1");
    const toBackend = report(s, "reviewer", "r1", fail(T_FAIL_BACKEND));
    expect(toBackend.r).toMatchObject({ settled: true, offPlan: "@backend" });
    expect(planOfS(s).off_plan_target).toBe("@backend");
    expect(toBackend.line).toMatch(/^NEXT: Task @backend \(off the plan/);
    dispatch(s, "backend", "b1");
    // While @backend runs: WAIT, named by the kept target.
    expect(next(s)).toMatch(/^WAIT: @backend still running \(agent b1\)/);
    const back = report(s, "backend", "b1", handoff(T_FIXED));
    expect(back.r).toMatchObject({ settled: true, offPlan: null });
    expect(planOfS(s).off_plan_target).toBeUndefined();
    expect(planOfS(s).loopbacks).toBe(1);
    expect(planOfS(s).steps.map((x) => x.status)).toEqual(["pending", "pending", "pending"]);
    expect(back.line).toMatch(NEXT_TEST);
  });

  it("Backend: a cold-review FAIL to @backend resets from @backend and keeps the manager review passed", () => {
    const s = session("Backend", ["@backend", "manager review"]);
    dispatch(s, "reviewer--cold-review", "c1");
    const r = report(s, "reviewer--cold-review", "c1", fail(B_COLD_FAIL));
    expect(status(s, "@backend")).toBe("pending");
    expect(status(s, "manager review")).toBe("done");
    expect(planOfS(s).loopbacks).toBe(1);
    expect(r.line).toMatch(/^NEXT: Task @backend$/);
  });

  it("Backend: a cold-review success names @test", () => {
    const s = session("Backend", ["@backend", "manager review"]);
    dispatch(s, "reviewer--cold-review", "c1");
    const r = report(s, "reviewer--cold-review", "c1", OK);
    expect(r.r.settled).toBe(true);
    expect(planOfS(s).loopbacks ?? 0).toBe(0);
    expect(r.line).toBe("NEXT: Task @test");
  });

  it("an off-plan success edge never passes an unfinished review stop", () => {
    const s = session("Backend", ["@backend"]);
    dispatch(s, "reviewer--cold-review", "c1");
    const r = report(s, "reviewer--cold-review", "c1", OK);
    expect(planOfS(s).route_target).toBe(2);
    expect(r.line).toMatch(/^STOP: manager review/);
  });

  it("Backend: @reviewer FAIL to @refactor, then @refactor's edge to @scribe names @scribe and skips @reviewer", () => {
    const s = session("Backend", ["@backend", "manager review", "@test"]);
    dispatch(s, "reviewer", "r1");
    expect(report(s, "reviewer", "r1", fail(B_FAIL_REFACTOR)).line).toMatch(/^NEXT: Task @refactor \(off the plan/);
    dispatch(s, "refactor", "f1");
    const r = report(s, "refactor", "f1", handoff(B_REFACTOR_SCRIBE));
    expect(planOfS(s).off_plan_target).toBeUndefined();
    expect(r.line).toBe("NEXT: Task @scribe; skips: @reviewer");
  });

  it("an off-plan agent's edge to another off-plan agent keeps that one as the target", () => {
    const s = session("Tests", ["@test"]);
    dispatch(s, "reviewer", "r1");
    report(s, "reviewer", "r1", fail(T_FAIL_REFACTOR));
    expect(planOfS(s).off_plan_target).toBe("@refactor");
    dispatch(s, "refactor", "f1");
    const r = report(s, "refactor", "f1", handoff(T_REFACTOR_BACKEND));
    expect(planOfS(s).off_plan_target).toBe("@backend");
    expect(r.line).toMatch(/^NEXT: Task @backend \(off the plan/);
  });

  it("an unrouted label from an off-plan workflow agent is settled and asks", () => {
    const s = session("Tests", ["@test"]);
    dispatch(s, "reviewer", "r1");
    report(s, "reviewer", "r1", fail(T_FAIL_BACKEND));
    dispatch(s, "backend", "b1");
    const r = report(s, "backend", "b1", handoff("something no edge names"));
    expect(r.r.settled).toBe(true);
    expect(s.state.handoff_issues).toHaveLength(1);
    expect(s.state.handoff_issues![0]).toMatchObject({ agent_id: "b1", kind: "unrouted" });
    expect(r.line).toMatch(/^ASK: 1 handoff problem/);
    // The report still cleared the kept target: its agent reported.
    expect(planOfS(s).off_plan_target).toBeUndefined();
  });

  it("an agent outside the recorded workflow, or with no type, is not settled", () => {
    const s = session("Tests");
    const base = { cfg, state: s.state, agentId: "x1", runStart: 1, message: OK, issue: null, nowIso: NOW };
    // reviewer--cold-review is a configured agent, but not a node of Tests.
    expect(settleHandback({ ...base, agentType: "reviewer--cold-review" })).toMatchObject({
      settled: false,
      reason: "no_step",
    });
    expect(settleHandback({ ...base, agentType: "" })).toMatchObject({ settled: false, reason: "no_step" });
    // No recorded workflow: an agent with no planned step is not settled either.
    const noWf = { ...s.state, workflow: undefined } as unknown as MaestroSession;
    expect(settleHandback({ ...base, state: noWf, agentType: "backend" })).toMatchObject({ settled: false });
  });

  it("advanceOffPlan: success never reopens a finished step; a target at the pivot needs no route", () => {
    let p = buildPlan(["@a", "@b", "@c"], NOW);
    p = (setPlanStep(p, "@a", "done", NOW) as { plan: SessionPlan }).plan;
    p = (setPlanStep(p, "@c", "done", NOW) as { plan: SessionPlan }).plan;
    expect(advanceOffPlan(p, { route: { kind: "success" }, successTarget: "@c" }, NOW).plan).toBe(p);
    expect(advanceOffPlan(p, { route: { kind: "success" }, successTarget: "@b" }, NOW).plan).toBe(p);
    expect(advanceOffPlan(p, { route: { kind: "success" }, successTarget: null }, NOW).plan).toBe(p);
    // An edge to a finished planned step before the pivot resets from it; once every step is finished, too.
    expect(advanceOffPlan(p, { route: { kind: "edge", edge: "x", target: "@a" } }, NOW).reset).toBe("@a");
  });
});

describe("401 gaps: a blocking report, a run before the target, a re-record (in-process)", () => {
  it.each([
    ["missing_payload", "no HANDOFF payload"],
    ["blocked", "the agent reported itself blocked"],
  ] as const)("a blocking %s report from the kept target's agent clears the target and asks", (kind, message) => {
    const s = session("Tests", ["@test"]);
    dispatch(s, "reviewer", "r1");
    report(s, "reviewer", "r1", fail(T_FAIL_BACKEND));
    expect(planOfS(s).off_plan_target).toBe("@backend");
    dispatch(s, "backend", "b1");
    const runStart = Date.parse(at(s.clock - 1));
    const r = settleHandback({
      cfg,
      state: s.state,
      agentId: "b1",
      agentType: "backend",
      runStart,
      message: "",
      issue: { kind, verdict: null, label: null, message },
      nowIso: at(s.clock++),
    });
    expect(r).toMatchObject({ settled: true, offPlan: null });
    s.state = r.state;
    expect(planOfS(s).off_plan_target).toBeUndefined();
    expect(s.state.handoff_issues).toHaveLength(1);
    expect(s.state.handoff_issues![0]).toMatchObject({ agent_id: "b1", kind });
    expect(next(s)).toMatch(/^ASK: 1 handoff problem\(s\), first @backend /);
  });

  it("WAIT names the first unreported run of the kept target's type, even one dispatched before the target was set", () => {
    const s = session("Tests");
    dispatch(s, "reviewer", "r1");
    dispatch(s, "backend", "b0"); // dispatched after the plan, before the FAIL that sets the target
    dispatch(s, "backend", "b1");
    const r = report(s, "reviewer", "r1", fail(T_FAIL_BACKEND));
    expect(planOfS(s).off_plan_target).toBe("@backend");
    expect(r.line).toMatch(/^WAIT: @backend still running \(agent b0\)/);
  });

  it("a re-record keeps the kept off-plan target unless the new plan has that step", () => {
    const s = session("Tests", ["@test"]);
    dispatch(s, "reviewer", "r1");
    report(s, "reviewer", "r1", fail(T_FAIL_BACKEND));
    const prior = planOfS(s);
    expect(prior.off_plan_target).toBe("@backend");
    expect(rerecordPlan(prior, ["@test", "@reviewer", "@scribe"], at(50)).plan.off_plan_target).toBe("@backend");
    expect(rerecordPlan(prior, ["@test", "@backend", "@reviewer"], at(50)).plan.off_plan_target).toBeUndefined();
  });
});

// ---- through the installed hooks ----------------------------------------------------------------------

const SESS = "sess-401-aaaa";
const SCOPE = "session-sess-401";

let tmp: string;
let home: string;
beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-401-")));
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

async function recorded(workflow = "Tests"): Promise<string> {
  const root = await fromTemplate("installed-401", path.join(tmp, "repo"), async (r) => {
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
  const set = projectScript(root, "maestro-set-session-workflow.cjs", [workflow]);
  expect(set.code, set.stderr).toBe(0);
  return root;
}

const readState = (root: string) =>
  JSON.parse(fs.readFileSync(path.join(root, ".claude", "maestro_sessions", SESS, "session.json"), "utf8"));
const hookPlan = (root: string): SessionPlan => readState(root).plan;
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
  // The payload every route out of this agent may expect, in the round it was given.
  const round = (readState(root).payload_rounds as Record<string, number> | undefined)?.[id] ?? 1;
  for (const receiver of agents) {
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

const prompt = (root: string, id: string, message: string) =>
  projectScript(root, "maestro-next-action.cjs", [], {
    cwd: root,
    session_id: SESS,
    hook_event_name: "UserPromptSubmit",
    prompt: `<agent-message from="${id}">${message}</agent-message>`,
  });

// A resume needs the run's stop in the log; with the UserPromptSubmit hook alone it is a fresh Task.
const NEXT_TEST = /^NEXT: (Task @test$|SendMessage t1 \(resume @test\))/;
const hookLine = (r: { stdout: string }) =>
  r.stdout.trim() ? (JSON.parse(r.stdout).hookSpecificOutput.additionalContext as string).split("\n").pop() : "";
const nextLine = (root: string) => {
  const n = projectScript(root, "maestro-task-status.cjs", ["next"]);
  expect(n.code, n.stderr).toBe(0);
  return n.stdout.trim().split("\n").pop() ?? "";
};

describe("an agent with no planned step, through the hooks (401)", () => {
  it.each([
    ["the UserPromptSubmit hook, then next", "hook"],
    ["the stop hook, then next", "stop"],
    ["both hooks, then next", "both"],
  ])("399 on Tests through %s: the plan resets from @test once", async (_name, via) => {
    const root = await recorded();
    const hand = (agent: string, id: string, message: string) => {
      if (via !== "stop") prompt(root, id, message);
      if (via !== "hook") stop(root, agent, id, message);
    };
    await start(root, "test", "t1");
    hand("test", "t1", OK);
    await start(root, "reviewer", "r1");
    hand("reviewer", "r1", fail(T_FAIL_BACKEND));
    if (via === "hook") {
      // After the hook settled the FAIL: `next` names @backend, WAITs while it runs.
      expect(nextLine(root)).toMatch(/^NEXT: Task @backend \(off the plan/);
      expect(hookPlan(root).off_plan_target).toBe("@backend");
    }
    await start(root, "backend", "b1");
    if (via === "hook") expect(nextLine(root)).toMatch(/^WAIT: @backend still running \(agent b1\)/);
    hand("backend", "b1", handoff(T_FIXED));
    expect(nextLine(root)).toMatch(NEXT_TEST);
    expect(nextLine(root)).toMatch(NEXT_TEST);
    const p = hookPlan(root);
    expect(p.loopbacks).toBe(1);
    expect(p.off_plan_target).toBeUndefined();
    expect(p.steps.map((x) => x.status)).toEqual(["pending", "pending", "pending"]);
    expect(Object.keys(readState(root).settled_runs ?? {})).toHaveLength(3);
  });

  it("the hook's own line after @backend's report names @test", async () => {
    const root = await recorded();
    await start(root, "test", "t1");
    prompt(root, "t1", OK);
    await start(root, "reviewer", "r1");
    expect(hookLine(prompt(root, "r1", fail(T_FAIL_BACKEND)))).toMatch(/^NEXT: Task @backend \(off the plan/);
    await start(root, "backend", "b1");
    expect(hookLine(prompt(root, "b1", handoff(T_FIXED)))).toMatch(NEXT_TEST);
  });

  it.each([
    ["the UserPromptSubmit hook alone", "hook"],
    ["the report, then the stop hook", "hook-stop"],
    ["the stop hook, then the report", "stop-hook"],
  ])("an unrouted label from an off-plan agent asks, through %s, with one record", async (_name, order) => {
    const root = await recorded();
    await start(root, "test", "t1");
    prompt(root, "t1", OK);
    await start(root, "reviewer", "r1");
    prompt(root, "r1", fail(T_FAIL_BACKEND));
    await start(root, "backend", "b1");
    const msg = handoff("something no edge names");
    if (order === "stop-hook") stop(root, "backend", "b1", msg);
    const line = hookLine(prompt(root, "b1", msg));
    if (order === "hook-stop") stop(root, "backend", "b1", msg);
    expect(line).toMatch(/^ASK: 1 handoff problem/);
    const issues = (readState(root).handoff_issues ?? []).filter((x: { agent_id: string }) => x.agent_id === "b1");
    expect(issues).toHaveLength(1);
    expect(nextLine(root)).toMatch(/^ASK: 1 handoff problem/);
  });

  it("an agent outside the recorded workflow prints nothing and is not settled", async () => {
    const root = await recorded();
    // reviewer--cold-review is configured, but not a node of the Tests workflow.
    await start(root, "reviewer--cold-review", "c1");
    expect(prompt(root, "c1", OK).stdout).toBe("");
    expect(readState(root).settled_runs).toBeUndefined();
  });
});

describe("401 gaps: reports replayed by one next call, and plan-step while a target is kept (through the hooks)", () => {
  it("several reports pending for one next call: the kept target clears once and the plan resets once", async () => {
    const root = await recorded();
    await start(root, "test", "t1");
    prompt(root, "t1", OK);
    await start(root, "reviewer", "r1");
    prompt(root, "r1", fail(T_FAIL_BACKEND));
    await start(root, "backend", "b1");
    prompt(root, "b1", handoff(T_FIXED));
    expect(nextLine(root)).toMatch(NEXT_TEST);
    const p = hookPlan(root);
    expect(p.off_plan_target).toBeUndefined();
    expect(p.loopbacks).toBe(1);
    expect(nextLine(root)).toMatch(NEXT_TEST);
    expect(hookPlan(root).loopbacks).toBe(1);
  });

  it("plan-step on a planned step leaves the kept off-plan target in place", async () => {
    const root = await recorded();
    await start(root, "test", "t1");
    prompt(root, "t1", OK);
    await start(root, "reviewer", "r1");
    prompt(root, "r1", fail(T_FAIL_BACKEND));
    expect(hookPlan(root).off_plan_target).toBe("@backend");
    const ps = projectScript(root, "maestro-task-status.cjs", ["plan-step", "@reviewer", "done"]);
    expect(ps.code, ps.stderr).toBe(0);
    expect(hookPlan(root).off_plan_target).toBe("@backend");
    expect(nextLine(root)).toMatch(/^NEXT: Task @backend \(off the plan/);
  });
});
