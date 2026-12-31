// `453`: a finished reply is understood the first time. A payload note after a label
// (`HANDOFF: success (payload: <path>)`) routes like the bare label at the hand-back gate, the stop
// judgement and the next action; a FAIL verdict with `success` and a note is still refused; a missing
// payload file is still reported; a later valid reply clears its earlier unrouted issues; a Refactor
// finding on a guarded file reaches the cold review through `next`. In-process, real config.

import { describe, it, expect } from "vitest";
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { checkHandoff, checkRoute } from "../../src/core/handoff-check.js";
import { checkPayload } from "../../src/core/handoff-check.js";
import { lastHandoffLabel, normalizeHandoffLabel } from "../../src/core/handoff-label.js";
import { judgeHandback } from "../../src/core/handback-gate.js";
import { nextAction, settleHandback } from "../../src/core/next-action.js";
import { advanceOffPlan, planForWorkflow, setPlanStep } from "../../src/core/plan.js";
import type { MaestroConfigV3, MaestroSession, SessionPlan } from "../../src/core/types.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(here, "../../../..");
const mj = JSON.parse(fs.readFileSync(path.join(REPO, ".claude/maestro.json"), "utf8")) as MaestroConfigV3;

const NOW = "2026-01-01T00:00:00.000Z";
const at = (s: number) => new Date(Date.parse(NOW) + s * 1000).toISOString();

const CODE = "FAIL: backend code (a test exposes a defect)";
const COLD_LABEL =
  "a fix (of a refactor finding, or asked for by @reviewer or @test) is done and node scripts/guard-diff-check.mjs, run by the backend before handing back, printed cold-review: cold review";
const SKIP_LABEL =
  "a fix (of a refactor finding, or asked for by @reviewer or @test) is done and node scripts/guard-diff-check.mjs, run by the backend before handing back, printed skip: tests";

const routesOf = (agent: string, wf = "default") => {
  const w = mj.workflows.find((x) => x.name === wf)!;
  return w.edges
    .filter((e) => e.from === agent && e.kind === "condition")
    .map((e) => ({ label: e.label!, receiver: "", channelFile: "" }));
};

describe("453: a payload note after a label is dropped before routing", () => {
  it.each([
    ["HANDOFF: success (payload: .claude/channels/task-453/test/backend.1.md)", "success"],
    ["HANDOFF: success (payload: `x/y.md`)", "success"],
    ["**HANDOFF: success (Payload: `p`)**", "success"],
    ["HANDOFF: " + CODE + " (payload: a.md)", CODE],
    ["HANDOFF: success (payload", "success"],
  ])("%s reads as %s", (msg, label) => {
    expect(lastHandoffLabel(msg)).toBe(label);
  });

  it("a note-less or non-payload parenthesis stays part of the label", () => {
    expect(normalizeHandoffLabel("success (payload)")).toBe("success (payload)");
    expect(normalizeHandoffLabel("fix (a) needed")).toBe("fix (a) needed");
    expect(normalizeHandoffLabel("tests_failed (needs fix)")).toBe("tests_failed (needs fix)");
    expect(lastHandoffLabel("HANDOFF: " + CODE)).toBe(CODE);
  });

  it("the stop judgement routes a label with a payload note like the bare label", () => {
    const routes = routesOf("test");
    const bare = "HANDOFF: " + CODE;
    expect(checkRoute(bare, routes, "default")).toBeNull();
    expect(
      checkRoute(bare + " (payload: `.claude/channels/task-453/backend/test.1.md`)", routes, "default")
    ).toBeNull();
    expect(checkRoute("HANDOFF: " + CODE + " (payload: a.md)", routes, "default")).toBeNull();
    expect(checkRoute("HANDOFF: nope (payload: a.md)", routes, "default")?.kind).toBe("unrouted");
  });

  it("the hand-back gate accepts a condition label with a payload note, and refuses a bad one", () => {
    const routes = routesOf("test");
    const ok = judgeHandback({
      toolName: "SubagentHandback",
      toolInput: { message: "report\nverdict: FAIL\nHANDOFF: " + CODE + " (payload: `x.md`)" },
      agentType: "test",
      routes,
      workflow: "default",
    });
    expect(ok).toEqual({ refuse: false, why: "sound" });
    const bad = judgeHandback({
      toolName: "SubagentHandback",
      toolInput: { message: "report\nHANDOFF: nope (payload: x.md)" },
      agentType: "test",
      routes,
      workflow: "default",
    });
    expect(bad).toMatchObject({ refuse: true, issue: { kind: "unrouted" } });
  });

  it("a FAIL verdict ending success with a payload note is still refused, at the gate and the stop judgement", () => {
    const msg = "verdict: FAIL\nHANDOFF: success (payload: `x.md`)";
    expect(checkHandoff(msg)).toMatchObject({ kind: "contradiction", label: "success" });
    const v = judgeHandback({
      toolName: "SendMessage",
      toolInput: { message: msg },
      agentType: "test",
      routes: routesOf("test"),
      workflow: "default",
    });
    expect(v).toMatchObject({ refuse: true, issue: { kind: "contradiction" } });
  });

  it("a missing payload file is still reported when the label carries a note", () => {
    const route = { label: CODE, receiver: "backend", channelFile: ".claude/channels/task-453/backend/test.1.md" };
    const issue = checkPayload("verdict: FAIL\nHANDOFF: " + CODE + " (payload: `x.md`)", [route], () => false);
    expect(issue).toMatchObject({ kind: "missing_payload", receivers: ["backend"] });
    expect(checkPayload("HANDOFF: " + CODE + " (payload: x.md)", [route], () => true)).toBeNull();
  });
});

// ---- the next action, on the real Refactor workflow ----------------------------------------------

type Sess = { state: MaestroSession; lines: unknown[]; clock: number };

function refactorSession(): Sess {
  const wf = mj.workflows.find((w) => w.name === "Refactor")!;
  let plan = planForWorkflow(wf, mj.workflow_instances, NOW);
  const steps = (plan as SessionPlan).steps;
  const at2 = steps.findIndex((x) => x.label === "@refactor");
  for (const st of steps.slice(0, at2)) {
    plan = (setPlanStep(plan, st.label, "done", NOW) as { plan: SessionPlan }).plan;
  }
  return { state: { workflow: "Refactor", plan } as unknown as MaestroSession, lines: [], clock: 1 };
}

function dispatch(s: Sess, agent: string, id: string) {
  s.lines.push({ ts: at(s.clock++), kind: "dispatch", agent, agent_id: id });
}

function report(s: Sess, agent: string, id: string, message: string, runStart?: number) {
  const start = runStart ?? Date.parse(at(s.clock - 1));
  s.lines.push({ ts: at(s.clock++), kind: "handoff", origin: agent, agent_id: id, output: message });
  const r = settleHandback({
    cfg: mj,
    state: s.state,
    agentId: id,
    agentType: agent,
    runStart: start,
    message,
    issue: null,
    nowIso: at(s.clock),
  });
  if (r.settled) s.state = r.state;
  const line = nextAction({
    projectDir: "/nonexistent",
    cfg: mj,
    state: s.state,
    lines: s.lines,
    scope: null,
    runId: null,
    reporterId: id,
  }).line;
  return { settled: r.settled, line };
}

describe("453: a Refactor finding on a guarded file reaches the cold review through next", () => {
  it("refactor -> backend -> cold review -> test, each step's line names the next agent", () => {
    const s = refactorSession();
    dispatch(s, "refactor", "r1");
    expect(report(s, "refactor", "r1", "HANDOFF: finding requires backend code changes").line).toMatch(/@backend/);
    dispatch(s, "backend", "b1");
    expect(report(s, "backend", "b1", "HANDOFF: " + COLD_LABEL).line).toMatch(/@reviewer--cold-review/);
    dispatch(s, "reviewer--cold-review", "c1");
    // Its change must reach the tests: the line after the cold review's success names @test.
    expect(report(s, "reviewer--cold-review", "c1", "verdict: SUCCESS\nHANDOFF: success").line).toMatch(/@test/);
  });

  it("the same finding whose backend printed skip goes to test, not the cold review", () => {
    const s = refactorSession();
    dispatch(s, "refactor", "r1");
    report(s, "refactor", "r1", "HANDOFF: finding requires backend code changes");
    dispatch(s, "backend", "b1");
    expect(report(s, "backend", "b1", "HANDOFF: " + SKIP_LABEL + " (payload: x.md)").line).toMatch(/@test/);
  });

  it("the Refactor workflow validates and carries the backend, frontend, test, reviewer and cold review nodes", () => {
    const w = mj.workflows.find((x) => x.name === "Refactor")!;
    const ids = w.nodes.map((n) => n.id);
    for (const id of ["refactor", "backend", "frontend", "test", "reviewer", "reviewer--cold-review"]) {
      expect(ids).toContain(id);
    }
    expect(w.edges.filter((e) => e.from === "backend" && e.to === "reviewer--cold-review")).toHaveLength(3);
  });
});

describe("453: a later valid reply clears its earlier unrouted issues only", () => {
  it("same agent id, a routed report: its unrouted issue goes; other kinds and other agents stay", () => {
    const s = refactorSession();
    dispatch(s, "refactor", "r1");
    // An unrouted reply first: the step stays open, the unrouted issue is recorded.
    const bad = settleHandback({
      cfg: mj,
      state: s.state,
      agentId: "r1",
      agentType: "refactor",
      runStart: Date.parse(at(s.clock - 1)),
      message: "HANDOFF: nope",
      issue: null,
      nowIso: at(s.clock++),
    });
    expect(bad).toMatchObject({ settled: true });
    s.state = (bad as { state: MaestroSession }).state;
    expect(s.state.handoff_issues?.map((x) => x.kind)).toContain("unrouted");
    // Seed the other kinds and agents' issues the rule must keep.
    const seeded = [
      ...(s.state.handoff_issues ?? []),
      { ts: NOW, agent: "backend", agent_id: "b9", kind: "unrouted", verdict: null, label: "x", message: "m" },
      { ts: NOW, agent: "refactor", agent_id: "r1", kind: "blocked", verdict: null, label: "blocked", message: "m" },
    ];
    s.state = { ...s.state, handoff_issues: seeded as MaestroSession["handoff_issues"] };
    // A later, valid reply of the SAME agent id (a new run, so a new settled key).
    const good = settleHandback({
      cfg: mj,
      state: s.state,
      agentId: "r1",
      agentType: "refactor",
      runStart: Date.parse(at(s.clock)),
      message: "HANDOFF: finding requires backend code changes",
      issue: null,
      nowIso: at(s.clock++),
    });
    expect(good).toMatchObject({ settled: true });
    const left = (good as { state: MaestroSession }).state.handoff_issues ?? [];
    expect(left.map((x) => [x.agent_id, x.kind])).toEqual([
      ["b9", "unrouted"],
      ["r1", "blocked"],
    ]);
  });
});

// ---- the printed cold-review command, as printed ------------------------------------------------------

describe("453: the printed cold-review command runs as printed and prints cold-review or skip", () => {
  it("the RUN line names the command from the Backend workflow's manager review edge", () => {
    const wf = mj.workflows.find((w) => w.name === "Backend")!;
    let plan = planForWorkflow(wf, mj.workflow_instances, NOW);
    const steps = (plan as SessionPlan).steps;
    const mr = steps.findIndex((x) => x.label === "manager review");
    for (const st of steps.slice(0, mr + 1)) {
      plan = (setPlanStep(plan, st.label, "done", NOW) as { plan: SessionPlan }).plan;
    }
    const s = { state: { workflow: "Backend", plan } as unknown as MaestroSession, lines: [] as unknown[] };
    const line = nextAction({
      projectDir: "/nonexistent",
      cfg: mj,
      state: s.state,
      lines: s.lines as never[],
      scope: null,
      runId: null,
      reporterId: null,
    }).line;
    expect(line).toMatch(
      /^RUN: node scripts\/guard-diff-check\.mjs — then take the edge it names: "on-track, .*prints cold-review.*" -> @reviewer--cold-review; otherwise NEXT @test$/
    );
  });

  it("the command as printed runs from the repo root and its last line is cold-review or skip", () => {
    const out = execFileSync("node", ["scripts/guard-diff-check.mjs"], { cwd: REPO, encoding: "utf8" });
    const last = out.trim().split("\n").pop();
    expect(["cold-review", "skip"]).toContain(last);
  });
});

// ---- q010 (453): the Refactor chain to done, each builder, and advanceOffPlan on every workflow ----

const BASE = "d886e58812ea4730ba97314a231d6b2e31de307e";
const labelFor = (builder: string, kind: string) =>
  `a fix (of a refactor finding, or asked for by @reviewer or @test) is done and node scripts/guard-diff-check.mjs, run by the ${builder} before handing back, printed ${kind}`;
const COLD_FAIL = {
  backend: "FAIL: blocking finding in guard, approval or hook code (cold review)",
  frontend: "FAIL: blocking finding in frontend code (cold review)",
};
const TEST_FAIL = {
  backend: "FAIL: backend code (a test exposes a defect)",
  frontend: "FAIL: frontend code (a test exposes a defect)",
};
const REVIEW_FAIL = {
  backend: "FAIL: backend code (style, data layer, error handling, security, or persistence)",
  frontend: "FAIL: frontend code (style, data layer, error handling, security, or persistence)",
};

/** Refactor finding routed to a builder; returns the session, positioned on the builder's report. */
function findingTo(builder: string, id = "b1"): Sess {
  const s = refactorSession();
  dispatch(s, "refactor", "r1");
  report(s, "refactor", "r1", "HANDOFF: finding requires " + builder + " code changes");
  dispatch(s, builder, id);
  return s;
}

describe("453: a Refactor finding runs the whole chain to done (q010)", () => {
  it("refactor, builder, cold review, test, reviewer, refactor resumed; done only after the last step", () => {
    const s = findingTo("backend");
    expect(report(s, "backend", "b1", "HANDOFF: " + COLD_LABEL).line).toMatch(/@reviewer--cold-review/);
    dispatch(s, "reviewer--cold-review", "c1");
    expect(report(s, "reviewer--cold-review", "c1", "verdict: SUCCESS\nHANDOFF: success").line).toMatch(/@test/);
    dispatch(s, "test", "t1");
    const midway = report(s, "test", "t1", "HANDOFF: success").line;
    expect(midway).toMatch(/@reviewer/);
    expect(midway).not.toMatch(/^NEXT: done/);
    dispatch(s, "reviewer", "v1");
    expect(report(s, "reviewer", "v1", "HANDOFF: success").line).toMatch(/@refactor/);
    dispatch(s, "refactor", "r1b");
    expect(report(s, "refactor", "r1b", "HANDOFF: success").line).toMatch(/^NEXT: done/);
  });

  it("a run with no finding: a bare refactor success is done at once", () => {
    const s = refactorSession();
    dispatch(s, "refactor", "r1");
    expect(report(s, "refactor", "r1", "HANDOFF: success").line).toMatch(/^NEXT: done/);
  });

  it("two findings in sequence: the second finding goes to its builder again, not to done", () => {
    const s = findingTo("backend");
    report(s, "backend", "b1", "HANDOFF: " + COLD_LABEL);
    dispatch(s, "reviewer--cold-review", "c1");
    report(s, "reviewer--cold-review", "c1", "verdict: SUCCESS\nHANDOFF: success");
    dispatch(s, "test", "t1");
    report(s, "test", "t1", "HANDOFF: success");
    dispatch(s, "reviewer", "v1");
    report(s, "reviewer", "v1", "HANDOFF: success");
    dispatch(s, "refactor", "r1b");
    const second = report(s, "refactor", "r1b", "HANDOFF: finding requires frontend code changes").line;
    expect(second).toMatch(/@frontend/);
    expect(second).not.toMatch(/^NEXT: done/);
  });
});

describe.each(["backend", "frontend"] as const)("453: the %s builder's loops and routes (q010)", (builder) => {
  it("a cold review FAIL loops back to the builder", () => {
    const s = findingTo(builder);
    report(s, builder, "b1", "HANDOFF: " + labelFor(builder, "cold-review: cold review"));
    dispatch(s, "reviewer--cold-review", "c1");
    expect(report(s, "reviewer--cold-review", "c1", "verdict: FAIL\nHANDOFF: " + COLD_FAIL[builder]).line).toMatch(
      new RegExp("@" + builder)
    );
  });

  it("a test FAIL loops back to the builder", () => {
    const s = findingTo(builder);
    report(s, builder, "b1", "HANDOFF: " + labelFor(builder, "skip: tests"));
    dispatch(s, "test", "t1");
    expect(report(s, "test", "t1", "HANDOFF: " + TEST_FAIL[builder]).line).toMatch(new RegExp("@" + builder));
  });

  it("a reviewer FAIL loops back to the builder, and its guarded fix then goes to the cold review", () => {
    const s = findingTo(builder);
    report(s, builder, "b1", "HANDOFF: " + labelFor(builder, "skip: tests"));
    dispatch(s, "test", "t1");
    report(s, "test", "t1", "HANDOFF: success");
    dispatch(s, "reviewer", "v1");
    expect(report(s, "reviewer", "v1", "HANDOFF: " + REVIEW_FAIL[builder]).line).toMatch(new RegExp("@" + builder));
    dispatch(s, builder, "b2");
    expect(report(s, builder, "b2", "HANDOFF: " + labelFor(builder, "cold-review: cold review")).line).toMatch(
      /@reviewer--cold-review/
    );
  });

  it("a bare success from the builder goes to the cold review", () => {
    const s = findingTo(builder);
    expect(report(s, builder, "b1", "HANDOFF: success").line).toMatch(/@reviewer--cold-review/);
  });
});

describe("453: advanceOffPlan on every workflow (q010)", () => {
  const planOf = (wf: string) => {
    const w = mj.workflows.find((x) => x.name === wf)!;
    return planForWorkflow(w, mj.workflow_instances, NOW) as SessionPlan;
  };
  const success = { kind: "success" } as const;

  it("a success toward an agent with no plan step becomes that agent's off-plan target", () => {
    const plan = planOf("Refactor");
    const r = advanceOffPlan(plan, { route: success, successTarget: "@reviewer" }, NOW);
    expect(r.offPlan).toBe("@reviewer");
    expect((r.plan as SessionPlan & { off_plan_target?: string }).off_plan_target).toBe("@reviewer");
    expect(r.plan.steps).toEqual(plan.steps);
  });

  it("the same off-plan rule holds in another workflow: a Backend success toward @refactor goes off the plan", () => {
    const plan = planOf("Backend");
    const r = advanceOffPlan(plan, { route: success, successTarget: "@refactor" }, NOW);
    expect(r.offPlan).toBe("@refactor");
    expect(r.plan.steps).toEqual(plan.steps);
  });

  it("a success target that is not an agent (no @) changes nothing", () => {
    const plan = planOf("Refactor");
    const r = advanceOffPlan(plan, { route: success, successTarget: "reviewer" }, NOW);
    expect(r.offPlan).toBeNull();
    expect(r.plan).toEqual(plan);
  });

  it("a success with no target changes nothing, also once every step is finished", () => {
    const plan = planOf("Refactor");
    expect(advanceOffPlan(plan, { route: success, successTarget: null }, NOW).offPlan).toBeNull();
    const done = { ...plan, steps: plan.steps.map((x) => ({ ...x, status: "done" as const })) };
    expect(advanceOffPlan(done, { route: success, successTarget: null }, NOW).offPlan).toBeNull();
  });

  it("a pending review stop survives an off-plan success: the stop stays pending", () => {
    const plan = planOf("Refactor");
    const mr = plan.steps.findIndex((x) => x.label === "manager review");
    expect(plan.steps[mr].status).toBe("pending");
    const r = advanceOffPlan(plan, { route: success, successTarget: "@test" }, NOW);
    expect(r.offPlan).toBe("@test");
    expect(r.plan.steps[mr].status).toBe("pending");
  });

  it("the off-plan success note prints success, not an empty edge name", () => {
    const s = findingTo("backend");
    report(s, "backend", "b1", "HANDOFF: " + COLD_LABEL);
    dispatch(s, "reviewer--cold-review", "c1");
    const note = nextActionNote(s, "reviewer--cold-review", "c1", "verdict: SUCCESS\nHANDOFF: success");
    expect(note).toContain("success leads to @test, which is not on the plan.");
    expect(note).not.toContain('edge ""');
  });

  it("the other workflows keep the base commit's step order and edges, except the printed guard command", () => {
    const base = JSON.parse(
      execFileSync("git", ["show", BASE + ":.claude/maestro.json"], { cwd: REPO, encoding: "utf8" })
    );
    // The manager review's cold-review edge names the command as printed: guard-diff-check.mjs takes no
    // base argument by default, so the <base>..HEAD part is gone. That is the one change allowed here.
    const OLD =
      "on-track, and `node scripts/guard-diff-check.mjs <base>..HEAD` prints cold-review (first pass only; prints skip: take the success edge)";
    const NEW =
      "on-track, and `node scripts/guard-diff-check.mjs` prints cold-review (first pass only; prints skip: take the success edge)";
    const printed = (e: { label?: string }) => (e.label === OLD ? { ...e, label: NEW } : e);
    for (const w of mj.workflows) {
      if (w.name === "Refactor") continue;
      const b = base.workflows.find((x: { name: string }) => x.name === w.name);
      expect(w.nodes.map((n) => n.id)).toEqual(b.nodes.map((n: { id: string }) => n.id));
      expect(w.edges).toEqual(b.edges.map(printed));
    }
  });
});

/** The note next-action prints for a settled report (`off-plan` success), read from the report's settle. */
function nextActionNote(s: Sess, agent: string, id: string, message: string): string {
  const start = Date.parse(at(s.clock - 1));
  const r = settleHandback({
    cfg: mj,
    state: s.state,
    agentId: id,
    agentType: agent,
    runStart: start,
    message,
    issue: null,
    nowIso: at(s.clock),
  });
  return (r as { note?: string }).note ?? "";
}
