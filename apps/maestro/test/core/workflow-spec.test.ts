// Coverage for task 063's workflow-spec module — `applyWorkflowSpec`/`workflowToSpec`, the
// mechanics behind the `create-workflow`/`update-workflow` skills. See
// `.claude/maestro-tasks/063-create-workflow-and-update-workflow-skills-over-a-workflow-spec-module.md`
// for the full acceptance-criteria list this file is checking off.
//
// Criterion 1 (round-trip exactness) is the one flagged in the task as having NO committed test —
// the implementing agent verified it with a throwaway scratch script rather than a real one. This
// file is that test.

import { describe, it, expect } from "vitest";

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { applyWorkflowSpec, workflowToSpec } from "../../src/core/workflow-spec.js";
import { defaultV3Config } from "../../src/core/seed.js";
import { handoffTable } from "../../src/core/render.js";
import type { WorkflowSpec } from "../../src/core/contracts.js";
import type { MaestroConfigV3, MaestroEdgeV3, MaestroWorkflowV3 } from "../../src/core/types.js";

// The three seeded profiles the task names: backend-only, infra-only, and fullstack. 6 + 3 + 6 =
// 15 workflows, matching the task's "15 workflows total across the three profiles."
const PROFILES: { label: string; chain: string[] }[] = [
  { label: "backend", chain: ["backend"] },
  { label: "infra", chain: ["infra"] },
  { label: "backend+frontend", chain: ["backend", "frontend"] },
];

describe("applyWorkflowSpec / workflowToSpec round-trip (acceptance criterion 1)", () => {
  let totalWorkflows = 0;

  for (const { label, chain } of PROFILES) {
    const cfg = defaultV3Config(chain);

    it(`covers every workflow in the ${label} profile`, () => {
      // Sanity on the fixture itself, so a seed.ts change that silently drops a workflow fails
      // here instead of the loop below quietly iterating over fewer cases.
      expect(cfg.workflows.length).toBeGreaterThan(0);
    });

    for (const wf of cfg.workflows) {
      totalWorkflows++;
      it(`round-trips "${wf.name}" in the ${label} profile exactly — nodes, edges, positions`, () => {
        const spec = workflowToSpec(wf, cfg.workflow_instances);
        const result = applyWorkflowSpec(cfg, spec, "update");

        expect(result.errors).toEqual([]);
        expect(result.createdInstances).toEqual([]);

        // Order-sensitive on purpose: a reordering of nodes/edges is itself a regression a
        // consumer (the canvas, the renderer) could observe.
        expect(result.workflow.nodes).toEqual(wf.nodes);
        expect(result.workflow.edges).toEqual(wf.edges);
        expect(result.workflow).toEqual(wf);
      });
    }
  }

  it("actually exercised 15 workflows across the three profiles", () => {
    expect(totalWorkflows).toBe(15);
  });
});

describe("update preserves hand-moved positions (acceptance criterion 3)", () => {
  it("keeps a node's mutated position after a spec round-trip in update mode", () => {
    const cfg = defaultV3Config(["backend"]);
    const wf = cfg.workflows.find((w) => w.name === "default") as MaestroWorkflowV3;
    expect(wf).toBeDefined();

    // Simulate a hand-drag in the desktop app: mutate one node's position to something the
    // layout code would never compute on its own.
    const draggedNodeId = "reviewer";
    const draggedPosition = { x: 452.69, y: 213.88 };
    const mutatedWorkflow: MaestroWorkflowV3 = {
      ...wf,
      nodes: wf.nodes.map((n) => (n.id === draggedNodeId ? { ...n, position: draggedPosition } : n)),
    };
    const mutatedCfg: MaestroConfigV3 = {
      ...cfg,
      workflows: cfg.workflows.map((w) => (w.name === "default" ? mutatedWorkflow : w)),
    };

    const spec = workflowToSpec(mutatedWorkflow, mutatedCfg.workflow_instances);
    const result = applyWorkflowSpec(mutatedCfg, spec, "update");

    expect(result.errors).toEqual([]);
    const reviewerNode = result.workflow.nodes.find((n) => n.id === draggedNodeId);
    expect(reviewerNode?.position).toEqual(draggedPosition);
    // And it's not just reviewer — every other node's position should also be untouched.
    for (const original of mutatedWorkflow.nodes) {
      const after = result.workflow.nodes.find((n) => n.id === original.id);
      expect(after?.position).toEqual(original.position);
    }
  });
});

describe("off-path condition endpoints get a side-column node (acceptance criterion 4)", () => {
  it("creates the `to` endpoint off-path when it names a step not in `steps`", () => {
    const cfg = defaultV3Config(["backend"]);
    const spec = {
      name: "off-path-to-test",
      steps: ["backend", "test"],
      conditions: [{ from: "test", to: "reviewer", label: "needs review" }],
    };
    const result = applyWorkflowSpec(cfg, spec, "create");

    expect(result.errors).toEqual([]);
    const reviewerNode = result.workflow.nodes.find((n) => n.id === "reviewer");
    expect(reviewerNode).toBeDefined();
    expect(reviewerNode?.position?.x).not.toBe(0);
    expect(reviewerNode?.position?.x).toBe(360);

    // The endpoints named IN steps stay on the main column (x: 0).
    const backendNode = result.workflow.nodes.find((n) => n.id === "backend");
    const testNode = result.workflow.nodes.find((n) => n.id === "test");
    expect(backendNode?.position?.x).toBe(0);
    expect(testNode?.position?.x).toBe(0);

    // The condition edge itself is present and wired correctly, not silently dropped.
    const edge = result.workflow.edges.find((e) => e.kind === "condition");
    expect(edge).toMatchObject({ from: "test", to: "reviewer", label: "needs review" });
  });

  it("creates the `from` endpoint off-path when it names a step not in `steps`", () => {
    const cfg = defaultV3Config(["backend"]);
    const spec = {
      name: "off-path-from-test",
      steps: ["backend", "test"],
      conditions: [{ from: "reviewer", to: "backend", label: "reviewer flags an issue" }],
    };
    const result = applyWorkflowSpec(cfg, spec, "create");

    expect(result.errors).toEqual([]);
    const reviewerNode = result.workflow.nodes.find((n) => n.id === "reviewer");
    expect(reviewerNode).toBeDefined();
    expect(reviewerNode?.position?.x).not.toBe(0);
    expect(reviewerNode?.position?.x).toBe(360);

    const edge = result.workflow.edges.find((e) => e.kind === "condition");
    expect(edge).toMatchObject({ from: "reviewer", to: "backend", label: "reviewer flags an issue" });
  });
});

describe("rejection cases (acceptance criteria 5, 6, 7)", () => {
  it("rejects a spec naming an agent the project does not offer, lists what IS available, invents nothing, writes nothing", () => {
    const cfg = defaultV3Config(["backend"]);
    const spec = { name: "brand-new", steps: ["backend", "totally-unavailable-agent"] };
    const result = applyWorkflowSpec(cfg, spec, "create");

    expect(result.errors.length).toBeGreaterThan(0);
    expect(result.errors.join(" ")).toMatch(/totally-unavailable-agent/);
    // Lists what IS available.
    for (const agent of cfg.agents_available) {
      expect(result.errors.join(" ")).toContain(agent);
    }
    expect(result.createdInstances).toEqual([]);
    // Nothing is invented: no new instance for the rejected agent.
    expect(result.config.workflow_instances.some((i) => i.name === "totally-unavailable-agent")).toBe(false);
    // The early-return path (workflow-spec.ts ~97-105 / the second errors-check ~206-214) hands
    // back the UNTOUCHED input config, not a copy with partial work applied.
    expect(result.config).toBe(cfg);
  });

  it("rejects two steps resolving to the same bare agent name before anything is built (same bare name, differing namespace)", () => {
    const cfg = defaultV3Config(["backend"]);
    // Seed two workflow_instances that both resolve to bare agent "backend": the existing
    // "backend" instance, and a second instance whose `agent` field carries a namespaced form of
    // the same bare name.
    const cfgWithNamespaced: MaestroConfigV3 = {
      ...cfg,
      workflow_instances: [
        ...cfg.workflow_instances,
        { name: "backend-2", agent: "maestro:backend", loaded_skills: [], referenced_skills: [] },
      ],
    };
    const spec = { name: "dup-agent", steps: ["backend", "backend-2"] };
    const result = applyWorkflowSpec(cfgWithNamespaced, spec, "create");

    expect(result.errors.length).toBeGreaterThan(0);
    expect(result.errors.join(" ")).toMatch(/backend/);
    expect(result.config).toBe(cfgWithNamespaced);
    expect(cfgWithNamespaced.workflows.some((w) => w.name === "dup-agent")).toBe(false);
  });

  it("rejects two distinct instance names that both point at the same agent", () => {
    const cfg = defaultV3Config(["backend"]);
    const cfgWithTwoBackends: MaestroConfigV3 = {
      ...cfg,
      workflow_instances: [
        ...cfg.workflow_instances,
        { name: "backend-again", agent: "backend", loaded_skills: [], referenced_skills: [] },
      ],
    };
    const spec = { name: "dup-agent-2", steps: ["backend", "backend-again"] };
    const result = applyWorkflowSpec(cfgWithTwoBackends, spec, "create");

    expect(result.errors.length).toBeGreaterThan(0);
    expect(result.config).toBe(cfgWithTwoBackends);
  });

  it("rejects create with a name that already exists", () => {
    const cfg = defaultV3Config(["backend"]);
    const spec = { name: "default", steps: ["backend"] };
    const result = applyWorkflowSpec(cfg, spec, "create");

    expect(result.errors.length).toBeGreaterThan(0);
    expect(result.errors.join(" ")).toMatch(/already exists/i);
    expect(result.config).toBe(cfg);
  });

  it("rejects update with a name that does not exist", () => {
    const cfg = defaultV3Config(["backend"]);
    const spec = { name: "does-not-exist", steps: ["backend"] };
    const result = applyWorkflowSpec(cfg, spec, "update");

    expect(result.errors.length).toBeGreaterThan(0);
    expect(result.errors.join(" ")).toMatch(/no workflow named/i);
    expect(result.config).toBe(cfg);
  });
});

// ── 417: a pass route is a success route outside the steps chain ───────────

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../");
const REAL_CONFIG = JSON.parse(
  fs.readFileSync(path.join(REPO_ROOT, ".claude", "maestro.json"), "utf8")
) as MaestroConfigV3;

/** The routes of a workflow as sorted (from, to, kind, label) tuples: what a round trip must keep. */
function routesOf(wf: MaestroWorkflowV3): string[] {
  return wf.edges.map((e) => JSON.stringify([e.from, e.to, e.kind, e.label ?? null])).sort();
}

/** Every node's stored position, by node id, as a sorted list. */
function positionsOf(wf: MaestroWorkflowV3): string[] {
  return wf.nodes.map((n) => JSON.stringify([n.id, n.position ?? null])).sort();
}

/** The case the ticket names: a cold review reached off the chain, passing on to `test`. */
const COLD_FLOW: WorkflowSpec = {
  name: "cold-flow",
  steps: ["backend", "test"],
  conditions: [
    { from: "backend", to: "reviewer", label: "needs review" },
    { from: "reviewer", to: "test", kind: "success" },
  ],
};

function withColdFlow(): MaestroConfigV3 {
  const created = applyWorkflowSpec(defaultV3Config(["backend"]), COLD_FLOW, "create");
  expect(created.errors).toEqual([]);
  return created.config;
}

function flowOf(cfg: MaestroConfigV3, name = "cold-flow"): MaestroWorkflowV3 {
  const wf = cfg.workflows.find((w) => w.name === name);
  expect(wf).toBeDefined();
  return wf as MaestroWorkflowV3;
}

/** A refused spec: its errors, with the config handed back untouched. Casts let a test send a bad `kind`. */
function refusal(spec: unknown, cfg: MaestroConfigV3, mode: "create" | "update"): string {
  const result = applyWorkflowSpec(cfg, spec as WorkflowSpec, mode);
  expect(result.errors.length).toBeGreaterThan(0);
  expect(result.config).toBe(cfg);
  return result.errors.join(" ");
}

const removedPassRoutes = (issues: { kind: string }[]) => issues.filter((i) => i.kind === "removed-pass-route");

describe("417: the real .claude/maestro.json round-trips in update mode (criterion 1)", () => {
  it("has the cold review's pass route in Backend and default, so the round trip covers it", () => {
    for (const name of ["Backend", "default"]) {
      const wf = REAL_CONFIG.workflows.find((w) => w.name === name);
      expect(wf?.edges).toContainEqual(
        expect.objectContaining({ from: "reviewer--cold-review", to: "test", kind: "success" })
      );
    }
  });

  for (const wf of REAL_CONFIG.workflows) {
    it(`keeps every route and node position of "${wf.name}" through workflowToSpec and an unchanged update`, () => {
      const spec = workflowToSpec(wf, REAL_CONFIG.workflow_instances);
      const result = applyWorkflowSpec(REAL_CONFIG, spec, "update");

      expect(result.errors).toEqual([]);
      expect(result.createdInstances).toEqual([]);
      expect(routesOf(result.workflow)).toEqual(routesOf(wf));
      expect(positionsOf(result.workflow)).toEqual(positionsOf(wf));
      expect(removedPassRoutes(result.issues)).toEqual([]);
    });
  }
});

describe("417: the orchestrator's handoff table does not change for any workflow (criterion 7)", () => {
  for (const wf of REAL_CONFIG.workflows) {
    it(`renders the same handoff table after an unchanged update of "${wf.name}"`, () => {
      const before = handoffTable(REAL_CONFIG);
      expect(before.length).toBeGreaterThan(0);
      const result = applyWorkflowSpec(REAL_CONFIG, workflowToSpec(wf, REAL_CONFIG.workflow_instances), "update");
      const after = {
        ...REAL_CONFIG,
        workflows: REAL_CONFIG.workflows.map((w) => (w.name === wf.name ? result.workflow : w)),
      };
      expect(handoffTable(after)).toBe(before);
    });
  }
});

describe("417: a pass route is created and kept in create and update mode (criterion 2)", () => {
  it("creates the pass route off the chain, with the new-edge handles and no label", () => {
    const cfg = withColdFlow();
    const wf = flowOf(cfg);
    expect(wf.edges.filter((e) => e.from === "reviewer")).toEqual([
      { from: "reviewer", to: "test", kind: "success", sourceHandle: "bottom", targetHandle: "top" },
    ]);
    expect(wf.nodes.find((n) => n.id === "reviewer")?.position?.x).toBe(360);
    // The chain itself is unchanged: backend leads on to test.
    expect(wf.edges).toContainEqual(expect.objectContaining({ from: "backend", to: "test", kind: "success" }));
  });

  it("keeps a label given on a pass route", () => {
    const spec: WorkflowSpec = {
      ...COLD_FLOW,
      conditions: [
        { from: "backend", to: "reviewer", label: "needs review" },
        { from: "reviewer", to: "test", kind: "success", label: "passed" },
      ],
    };
    const result = applyWorkflowSpec(defaultV3Config(["backend"]), spec, "create");
    expect(result.errors).toEqual([]);
    expect(flowOf(result.config).edges).toContainEqual(
      expect.objectContaining({ from: "reviewer", to: "test", kind: "success", label: "passed" })
    );
  });

  it("applies the same spec in update mode to the same route, and workflowToSpec reads it back", () => {
    const cfg = withColdFlow();
    const updated = applyWorkflowSpec(cfg, COLD_FLOW, "update");

    expect(updated.errors).toEqual([]);
    expect(removedPassRoutes(updated.issues)).toEqual([]);
    expect(routesOf(updated.workflow)).toEqual(routesOf(flowOf(cfg)));
    const spec = workflowToSpec(flowOf(updated.config), updated.config.workflow_instances);
    expect(spec.steps).toEqual(["backend", "test"]);
    expect(spec.conditions).toContainEqual({ from: "reviewer", to: "test", kind: "success" });
    expect(spec.conditions?.find((c) => c.kind === "success")).not.toHaveProperty("label");
  });

  it("keeps a stored pass route's handles, matched by its endpoints, when its label changes", () => {
    const cfg = withColdFlow();
    const wf = flowOf(cfg);
    const handled: MaestroWorkflowV3 = {
      ...wf,
      edges: wf.edges.map((e) =>
        e.from === "reviewer" && e.to === "test" && e.kind === "success"
          ? { ...e, sourceHandle: "left", targetHandle: "right" }
          : e
      ),
    };
    const stored: MaestroConfigV3 = {
      ...cfg,
      workflows: cfg.workflows.map((w) => (w.name === "cold-flow" ? handled : w)),
    };
    const relabelled: WorkflowSpec = {
      ...COLD_FLOW,
      conditions: [
        { from: "backend", to: "reviewer", label: "needs review" },
        { from: "reviewer", to: "test", kind: "success", label: "passed" },
      ],
    };
    const result = applyWorkflowSpec(stored, relabelled, "update");

    expect(result.errors).toEqual([]);
    expect(result.workflow.edges.find((e) => e.from === "reviewer" && e.to === "test")).toMatchObject({
      kind: "success",
      label: "passed",
      sourceHandle: "left",
      targetHandle: "right",
    });
  });
});

describe("417: an update keeps a skill step's stored node id (added to the ticket's list)", () => {
  it("keeps skill-1, its position and its routes when the spec still names the skill", () => {
    const wf: MaestroWorkflowV3 = {
      name: "skilled",
      nodes: [
        { id: "backend", type: "agent", instance: "backend", position: { x: 0, y: 140 } },
        { id: "skill-1", type: "skill", skill: "expressjs", position: { x: 0, y: 300 } },
      ],
      edges: [
        { from: "main-session", to: "backend", kind: "success", sourceHandle: "bottom", targetHandle: "top" },
        { from: "backend", to: "skill-1", kind: "success", sourceHandle: "bottom", targetHandle: "top" },
      ],
    };
    const base = defaultV3Config(["backend"]);
    const cfg: MaestroConfigV3 = { ...base, skills_available: ["expressjs"], workflows: [...base.workflows, wf] };

    const spec = workflowToSpec(wf, cfg.workflow_instances);
    expect(spec.steps).toEqual(["backend", "skill:expressjs"]);
    const result = applyWorkflowSpec(cfg, spec, "update");

    expect(result.errors).toEqual([]);
    expect(result.workflow.nodes.find((n) => n.type === "skill")).toMatchObject({
      id: "skill-1",
      skill: "expressjs",
      position: { x: 0, y: 300 },
    });
    expect(result.workflow.nodes.some((n) => n.id === "expressjs")).toBe(false);
    expect(routesOf(result.workflow)).toEqual(routesOf(wf));
  });
});

describe("417: kind and label are checked, and a step takes one success route (criterion 4)", () => {
  const CHAIN = ["backend", "test"];
  const bad: { name: string; conditions: unknown[]; steps?: string[]; message: RegExp }[] = [
    {
      name: "an unknown kind",
      conditions: [{ from: "backend", to: "reviewer", kind: "condition", label: "x" }],
      message: /has an unknown kind "condition"/,
    },
    {
      name: "another unknown kind",
      conditions: [{ from: "reviewer", to: "test", kind: "failure" }],
      message: /has an unknown kind "failure"/,
    },
    {
      name: "a null kind",
      conditions: [{ from: "backend", to: "reviewer", kind: null, label: "x" }],
      message: /has an unknown kind null/,
    },
    {
      name: "a condition route without a label",
      conditions: [{ from: "backend", to: "reviewer" }],
      message: /"backend" to "reviewer" is a condition route and needs a label/,
    },
    {
      name: "a condition route with a blank label",
      conditions: [{ from: "backend", to: "reviewer", label: "   " }],
      message: /is a condition route and needs a label/,
    },
    {
      name: "a condition route with an empty label",
      conditions: [{ from: "backend", to: "reviewer", label: "" }],
      message: /is a condition route and needs a label/,
    },
    {
      name: "a second success route from a chain step that already goes on",
      conditions: [{ from: "backend", to: "reviewer", kind: "success" }],
      message: /is a second success route: "backend" already goes to "test" on success/,
    },
    {
      name: "a success route repeating the chain edge it would duplicate",
      conditions: [{ from: "backend", to: "test", kind: "success" }],
      message: /is a second success route/,
    },
    {
      name: "a success route from main-session, which already leads to the first step",
      conditions: [{ from: "main-session", to: "reviewer", kind: "success" }],
      message: /"main-session" already goes to "backend" on success/,
    },
    {
      name: "two success routes from one off-path step",
      conditions: [
        { from: "reviewer", to: "test", kind: "success" },
        { from: "reviewer", to: "backend", kind: "success" },
      ],
      message: /is a second success route: "reviewer" already goes to "test"/,
    },
  ];

  for (const c of bad) {
    it(`refuses ${c.name}, names it, and writes nothing, in create and in update mode`, () => {
      const spec = { name: "cold-flow", steps: c.steps ?? CHAIN, conditions: c.conditions };
      const message = refusal(spec, defaultV3Config(["backend"]), "create");
      expect(message).toMatch(c.message);
      expect(refusal(spec, withColdFlow(), "update")).toMatch(c.message);
    });
  }

  it("accepts a pass route from the last step of the chain, which has no next step yet", () => {
    const spec = { name: "tail-flow", steps: CHAIN, conditions: [{ from: "test", to: "reviewer", kind: "success" }] };
    const result = applyWorkflowSpec(defaultV3Config(["backend"]), spec as WorkflowSpec, "create");
    expect(result.errors).toEqual([]);
    expect(flowOf(result.config, "tail-flow").edges).toContainEqual(
      expect.objectContaining({ from: "test", to: "reviewer", kind: "success" })
    );
  });

  it("accepts a condition route that has a label and no kind, as before", () => {
    const spec: WorkflowSpec = {
      name: "plain",
      steps: CHAIN,
      conditions: [{ from: "backend", to: "reviewer", label: "x" }],
    };
    expect(applyWorkflowSpec(defaultV3Config(["backend"]), spec, "create").errors).toEqual([]);
  });
});

describe("417: a removed pass route is named in the issues, and only then (criterion 5)", () => {
  const LEAVE_OUT: WorkflowSpec = {
    name: "cold-flow",
    steps: ["backend", "test"],
    conditions: [{ from: "backend", to: "reviewer", label: "needs review" }],
  };

  it("names the pass route an update leaves out, and still applies the update", () => {
    const result = applyWorkflowSpec(withColdFlow(), LEAVE_OUT, "update");

    expect(result.errors).toEqual([]);
    expect(flowOf(result.config).edges.some((e) => e.from === "reviewer" && e.kind === "success")).toBe(false);
    expect(removedPassRoutes(result.issues)).toEqual([
      {
        kind: "removed-pass-route",
        workflow: "cold-flow",
        detail:
          'The update removed the pass route from "reviewer" to "test" of workflow "cold-flow": the spec left it out. ' +
          'To keep it, add {"from":"reviewer","to":"test","kind":"success"} to its conditions.',
      },
    ]);
  });

  it("puts the label of a labelled pass route into the entry the message suggests", () => {
    const labelled: WorkflowSpec = {
      ...COLD_FLOW,
      conditions: [
        { from: "backend", to: "reviewer", label: "needs review" },
        { from: "reviewer", to: "test", kind: "success", label: "passed" },
      ],
    };
    const cfg = applyWorkflowSpec(defaultV3Config(["backend"]), labelled, "create").config;
    const issues = removedPassRoutes(applyWorkflowSpec(cfg, LEAVE_OUT, "update").issues);
    expect(issues).toHaveLength(1);
    expect(issues[0].detail).toContain('{"from":"reviewer","to":"test","kind":"success","label":"passed"}');
  });

  it("reports a pass route that an update re-points to another step", () => {
    const spec: WorkflowSpec = {
      name: "cold-flow",
      steps: ["backend", "test"],
      conditions: [
        { from: "backend", to: "reviewer", label: "needs review" },
        { from: "reviewer", to: "backend", kind: "success" },
      ],
    };
    const issues = removedPassRoutes(applyWorkflowSpec(withColdFlow(), spec, "update").issues);
    expect(issues).toHaveLength(1);
    expect(issues[0].detail).toContain('the pass route from "reviewer" to "test"');
  });

  it("reports a pass route that an update turns into a condition route", () => {
    const spec: WorkflowSpec = {
      name: "cold-flow",
      steps: ["backend", "test"],
      conditions: [
        { from: "backend", to: "reviewer", label: "needs review" },
        { from: "reviewer", to: "test", label: "passes" },
      ],
    };
    const result = applyWorkflowSpec(withColdFlow(), spec, "update");
    expect(removedPassRoutes(result.issues)).toHaveLength(1);
    expect(result.workflow.edges).toContainEqual(
      expect.objectContaining({ from: "reviewer", to: "test", kind: "condition" })
    );
  });

  it("reports nothing when the update keeps the pass route", () => {
    const result = applyWorkflowSpec(withColdFlow(), COLD_FLOW, "update");
    expect(removedPassRoutes(result.issues)).toEqual([]);
  });

  it("reports nothing when the route's from step left the workflow", () => {
    const spec: WorkflowSpec = { name: "cold-flow", steps: ["backend", "test"] };
    const result = applyWorkflowSpec(withColdFlow(), spec, "update");
    expect(result.workflow.nodes.some((n) => n.id === "reviewer")).toBe(false);
    expect(removedPassRoutes(result.issues)).toEqual([]);
  });

  it("reports nothing when the route's to step left the workflow", () => {
    const spec: WorkflowSpec = {
      name: "cold-flow",
      steps: ["backend"],
      conditions: [{ from: "backend", to: "reviewer", label: "needs review" }],
    };
    const result = applyWorkflowSpec(withColdFlow(), spec, "update");
    expect(result.workflow.nodes.some((n) => n.id === "test")).toBe(false);
    expect(removedPassRoutes(result.issues)).toEqual([]);
  });

  it("reports nothing when the route moved into the steps chain", () => {
    const spec: WorkflowSpec = {
      name: "cold-flow",
      steps: ["backend", "reviewer", "test"],
      conditions: [{ from: "backend", to: "reviewer", label: "needs review" }],
    };
    const result = applyWorkflowSpec(withColdFlow(), spec, "update");
    expect(result.workflow.edges).toContainEqual(
      expect.objectContaining({ from: "reviewer", to: "test", kind: "success" })
    );
    expect(removedPassRoutes(result.issues)).toEqual([]);
  });

  it("treats a success edge that closes a loop of the chain as a pass route, kept by a round trip and named when dropped", () => {
    const created = applyWorkflowSpec(
      defaultV3Config(["backend"]),
      { name: "loop", steps: ["backend", "test"] },
      "create"
    );
    const loopEdge: MaestroEdgeV3 = {
      from: "test",
      to: "backend",
      kind: "success",
      sourceHandle: "bottom",
      targetHandle: "top",
    };
    const stored: MaestroWorkflowV3 = {
      ...flowOf(created.config, "loop"),
      edges: [...flowOf(created.config, "loop").edges, loopEdge],
    };
    const cfg: MaestroConfigV3 = {
      ...created.config,
      workflows: created.config.workflows.map((w) => (w.name === "loop" ? stored : w)),
    };

    const spec = workflowToSpec(stored, cfg.workflow_instances);
    expect(spec.conditions).toEqual([{ from: "test", to: "backend", kind: "success" }]);
    const kept = applyWorkflowSpec(cfg, spec, "update");
    expect(kept.errors).toEqual([]);
    expect(routesOf(kept.workflow)).toEqual(routesOf(stored));
    expect(removedPassRoutes(kept.issues)).toEqual([]);

    const dropped = applyWorkflowSpec(cfg, { name: "loop", steps: ["backend", "test"] }, "update");
    const issues = removedPassRoutes(dropped.issues);
    expect(issues).toHaveLength(1);
    expect(issues[0].detail).toContain('the pass route from "test" to "backend"');
  });
});
