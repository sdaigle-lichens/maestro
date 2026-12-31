// `457`: a wrong last line that says clearly what it means. A repeated `HANDOFF:` prefix reads as one, and the
// bare name of the step's one success receiver, in a SUCCESS report, routes as success and is recorded as a
// near miss. Every reader gives the same answer: the gate, the stop judgement, the next action and the plan,
// and the missing-payload check of a resumed receiver. Pure functions first, then the real installed scripts.

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { judgeHandback } from "../../src/core/handback-gate.js";
import { handbackRoute } from "../../src/core/handback-judge.js";
import { checkRoute } from "../../src/core/handoff-check.js";
import { lastHandoffLabel, normalizeHandoffLabel } from "../../src/core/handoff-label.js";
import { handoffRoutes, routesFrom } from "../../src/core/handoff-routes.js";
import { nextAction, settleHandback } from "../../src/core/next-action.js";
import { planForWorkflow, setPlanStep } from "../../src/core/plan.js";
import { expectedLoopbackPayloads, latestWorkflowHandoff } from "../../src/core/resume-delivery.js";
import type { MaestroConfigV3, MaestroSession, SessionPlan } from "../../src/core/types.js";
import { configOf, hookSession, SCOPE, type Edge } from "../helpers/hook-session-457.js";

vi.setConfig({ testTimeout: 30_000 });

const NOW = "2026-01-01T00:00:00.000Z";
const AGENTS = ["backend", "test", "reviewer", "scribe"];
const BASE: Edge[] = [
  ["main-session", "backend"],
  ["backend", "test"],
  ["test", "reviewer"],
  ["reviewer", "scribe"],
  ["test", "backend", "tests failed"],
];
const cfg = configOf(AGENTS, BASE);

const routesOf = (c: MaestroConfigV3, agent = "test") =>
  routesFrom(handoffRoutes(c.workflows, c.workflow_instances), agent);
const refused = (c: MaestroConfigV3, message: string) =>
  judgeHandback({
    toolName: "SubagentHandback",
    toolInput: { message },
    agentType: "test",
    routes: routesOf(c),
    workflow: "feature",
  }).refuse;

/** One report of `test`, settled on a plan whose steps before it are done. */
function settled(c: MaestroConfigV3, message: string) {
  const wf = c.workflows[0]!;
  let plan = planForWorkflow(wf, c.workflow_instances, NOW) as SessionPlan;
  plan = (setPlanStep(plan, "@backend", "done", NOW) as { plan: SessionPlan }).plan;
  const r = settleHandback({
    cfg: c,
    state: { workflow: "feature", plan } as unknown as MaestroSession,
    agentId: "t1",
    agentType: "test",
    runStart: Date.parse(NOW),
    message,
    issue: checkRoute(message, routesOf(c), "feature"),
    nowIso: NOW,
  });
  if (!r.settled) throw new Error("not settled");
  const { line } = nextAction({
    projectDir: "/nonexistent",
    cfg: c,
    state: r.state,
    lines: [{ ts: NOW, kind: "handoff", origin: "test", agent_id: "t1", output: message }],
    scope: null,
    runId: null,
    reporterId: "t1",
  });
  const status = Object.fromEntries(r.state.plan!.steps.map((s) => [s.label, s.status]));
  return { line, status, issues: r.state.handoff_issues ?? [] };
}

describe("457: a repeated HANDOFF prefix reads as one", () => {
  it.each([
    ["HANDOFF: HANDOFF: success", "success"],
    ["HANDOFF: handoff : HANDOFF: success", "success"],
    ["**HANDOFF: HANDOFF: tests failed**", "tests failed"],
    ['HANDOFF: "HANDOFF: success"', "success"],
    ["HANDOFF: HANDOFF: success (payload: `a.md`)", "success"],
  ])("%s", (message, label) => {
    expect(lastHandoffLabel(message)).toBe(label);
  });

  it("a prefix with no label is no label, and a label that only starts with the word is unchanged", () => {
    expect(lastHandoffLabel("HANDOFF: HANDOFF:")).toBeNull();
    expect(normalizeHandoffLabel("handoff notes missing")).toBe("handoff notes missing");
    expect(normalizeHandoffLabel("tests failed, see HANDOFF: x")).toBe("tests failed, see HANDOFF: x");
  });

  it.each([
    ["success", "verdict: SUCCESS", /@reviewer/, "done"],
    ["tests failed", "verdict: FAIL", /@backend/, null],
  ])("before `%s` it routes like the single prefix everywhere", (label, verdict, next, status) => {
    const [once, twice] = [`${verdict}\nHANDOFF: ${label}`, `${verdict}\nHANDOFF: HANDOFF: ${label}`];
    expect(refused(cfg, twice)).toBe(false);
    expect(checkRoute(twice, routesOf(cfg), "feature")).toBeNull();
    expect(handbackRoute(twice, "test", cfg.workflows[0]!, cfg)).toEqual(
      handbackRoute(once, "test", cfg.workflows[0]!, cfg)
    );
    const r = settled(cfg, twice);
    expect(r).toEqual(settled(cfg, once));
    expect(r.line).toMatch(next);
    expect(r.issues).toEqual([]);
    if (status) expect(r.status["@test"]).toBe(status);
  });

  it("a FAIL verdict with a repeated prefix before success is still a contradiction", () => {
    expect(refused(cfg, "verdict: FAIL\nHANDOFF: HANDOFF: success")).toBe(true);
  });
});

describe("457: the success receiver's bare name in a SUCCESS report", () => {
  const good = "verdict: SUCCESS\nHANDOFF: reviewer";

  it.each([good, "verdict: SUCCESS\nHANDOFF: Reviewer.", '"verdict": "SUCCESS"\nHANDOFF: HANDOFF: reviewer'])(
    "%j routes as success at the gate, the stop judgement, the plan and the next action",
    (message) => {
      expect(refused(cfg, message)).toBe(false);
      expect(checkRoute(message, routesOf(cfg), "feature")).toMatchObject({ kind: "near_miss", edge: "success" });
      expect(handbackRoute(message, "test", cfg.workflows[0]!, cfg)).toEqual({ kind: "success" });
      const r = settled(cfg, message);
      expect(r.status).toMatchObject({ "@test": "done", "@reviewer": "pending" });
      expect(r.line).toMatch(/^NEXT: .*@reviewer/);
      expect(r.issues).toMatchObject([
        { kind: "near_miss", edge: "success", label: expect.stringMatching(/^reviewer$/i) },
      ]);
    }
  );

  const logged = (output: string) => ({
    kind: "handoff",
    origin: "test",
    agent_id: "t1",
    label: lastHandoffLabel(output),
    output,
  });
  const expected = (c: MaestroConfigV3, output: string) =>
    expectedLoopbackPayloads(
      latestWorkflowHandoff([logged(output)]),
      routesOf(c).map((r) => ({ ...r, scope: SCOPE })) as never,
      "reviewer",
      routesOf(c)
    ).length;

  it("the missing-payload check of a resumed receiver reads it as success, by the logged verdict", () => {
    expect(expected(cfg, good)).toBe(1);
    expect(expected(cfg, "verdict: SUCCESS\nHANDOFF: success")).toBe(1);
    expect(expected(cfg, "verdict: FAIL\nHANDOFF: reviewer")).toBe(0);
    expect(expected(cfg, "HANDOFF: reviewer")).toBe(0);
  });

  const shared = configOf(AGENTS, [...BASE, ["test", "reviewer", "design question"]]);
  const repeated = configOf(AGENTS, [...BASE, ["test", "reviewer", "tests failed"]]);
  const viaReview = configOf(AGENTS, [...BASE, ["test", "mr", "direction unclear"], ["mr", "reviewer"]], {
    mr: { type: "manager_review" },
  });
  const twoReceivers = configOf(AGENTS, [...BASE, ["test", "scribe"]]);

  it.each<[string, MaestroConfigV3, string]>([
    ["a FAIL verdict", cfg, "verdict: FAIL\nHANDOFF: reviewer"],
    ["no verdict", cfg, "All green.\nHANDOFF: reviewer"],
    ["a condition edge to the same agent", shared, good],
    ["a condition edge to it whose label another edge has too", repeated, good],
    ["a condition edge to it through a review step", viaReview, good],
    ["two success receivers", twoReceivers, good],
    ["another workflow agent", cfg, "verdict: SUCCESS\nHANDOFF: scribe"],
    ["an unknown agent", cfg, "verdict: SUCCESS\nHANDOFF: refactor"],
    ["another word after it", cfg, "verdict: SUCCESS\nHANDOFF: reviewer next"],
    ["another word before it", cfg, "verdict: SUCCESS\nHANDOFF: to reviewer"],
    ["a longer agent name", cfg, "verdict: SUCCESS\nHANDOFF: reviewer--cold-review"],
  ])("stays unrouted with %s", (_why, c, message) => {
    expect(refused(c, message)).toBe(true);
    expect(checkRoute(message, routesOf(c), "feature")?.kind).toBe("unrouted");
    expect(handbackRoute(message, "test", c.workflows[0]!, c)).toBeNull();
    const r = settled(c, message);
    expect(r.status["@test"]).not.toBe("done");
    expect(r.line).toMatch(/^ASK/);
    expect(r.issues.map((x) => x.kind)).toEqual(["unrouted"]);
    expect(expected(c, message)).toBe(0);
  });
});

describe("457: the same labels through the real installed scripts", () => {
  let tmp: string;
  beforeEach(() => (tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-457-line-")))));
  afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const payload = `.claude/channels/${SCOPE}/reviewer/test.1.md`;

  it("with its payload: a near miss, logged as success, and nothing missing on the resume", async () => {
    const s = await hookSession(tmp, "last-line", cfg);
    s.start("test", "t1");
    s.write("reviewer", "test.1.md", "{}\n");
    expect(s.stop("test", "t1", "verdict: SUCCESS\nHANDOFF: reviewer")).toContain("Routed as success");
    expect(s.state().handoff_issues).toMatchObject([{ kind: "near_miss", label: "reviewer", edge: "success" }]);
    expect(s.log().find((l) => l.kind === "handoff")).toMatchObject({ label: "reviewer", status: "success" });
    expect(s.run("maestro-resume-target.cjs", ["reviewer"])).not.toContain("missing:");
    expect(s.run("maestro-task-status.cjs", ["handoff-issues"])).toContain("routed reviewer -> success");
  });

  it.each(["reviewer", "HANDOFF: success", "HANDOFF: reviewer"])(
    "`HANDOFF: %s` without the payload: named at the stop and again at the resume",
    async (label) => {
      const s = await hookSession(tmp, "last-line", cfg);
      s.start("test", "t1");
      s.stop("test", "t1", `verdict: SUCCESS\nHANDOFF: ${label}`);
      expect(s.state().handoff_issues).toMatchObject([{ kind: "missing_payload", files: [payload] }]);
      expect(s.run("maestro-resume-target.cjs", ["reviewer"])).toContain(`missing: ${payload} (from test)`);
    }
  );

  it("with a FAIL verdict the resume asks for no payload and the stop says unrouted", async () => {
    const s = await hookSession(tmp, "last-line", cfg);
    s.start("test", "t1");
    s.stop("test", "t1", "verdict: FAIL\nHANDOFF: reviewer");
    expect(s.state().handoff_issues).toMatchObject([{ kind: "unrouted" }]);
    expect(s.log().find((l) => l.kind === "handoff")?.status).not.toBe("success");
    expect(s.run("maestro-resume-target.cjs", ["reviewer"])).not.toContain("missing:");
  });
});
