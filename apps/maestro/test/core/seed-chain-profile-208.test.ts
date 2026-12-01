// Task 208: the private `chainProfile` helper is the one place the implementation-agent fallback
// (detected agents, else ["backend"]) and the infra-only decision are made. `seededAgentNames` and
// `defaultV3Config` both read it. These tests pin the three chains the refactor touches, through
// the two public entry points only, so a future drift between them fails here.

import { describe, it, expect } from "vitest";

import { defaultV3Config, seededAgentNames } from "../../src/core/seed.js";

describe("chainProfile through seededAgentNames and defaultV3Config (task 208)", () => {
  it("falls back to the backend agent for an empty detected chain", () => {
    expect(seededAgentNames([])).toEqual(["backend", "refactor", "reviewer", "scribe", "test"]);
  });

  it("gives an empty chain the same full profile as an explicit ['backend'] chain", () => {
    expect(defaultV3Config([])).toEqual(defaultV3Config(["backend"]));
    expect(seededAgentNames([])).toEqual(seededAgentNames(["backend"]));
  });

  it("seeds the full six-workflow profile for an empty chain, with backend as the implementation step", () => {
    const cfg = defaultV3Config([]);
    expect(new Set(cfg.workflows.map((w) => w.name))).toEqual(
      new Set(["default", "tdd", "Refactor", "Documentation", "Review", "Tests"])
    );
    expect(new Set(cfg.workflow_instances.map((i) => i.name))).toEqual(
      new Set(["backend", "test", "reviewer", "refactor", "scribe"])
    );
    const wf = cfg.workflows.find((w) => w.name === "default")!;
    expect(wf.nodes.some((n) => n.id === "backend")).toBe(true);
    expect(wf.nodes.some((n) => n.id === "infra")).toBe(false);
  });

  it("treats a lone infra chain as the infra-only profile: infra/reviewer/scribe, no test or refactor", () => {
    expect(seededAgentNames(["infra"])).toEqual(["infra", "reviewer", "scribe"]);
    const cfg = defaultV3Config(["infra"]);
    expect(new Set(cfg.workflows.map((w) => w.name))).toEqual(new Set(["default", "Documentation", "Review"]));
    expect(new Set(cfg.workflow_instances.map((i) => i.name))).toEqual(new Set(["infra", "reviewer", "scribe"]));
    expect(cfg.workflows.flatMap((w) => w.nodes).some((n) => n.id === "test" || n.id === "refactor")).toBe(false);
  });

  it("does not take the infra-only profile for ['infra','backend']: full profile, infra as an ordinary step", () => {
    expect(seededAgentNames(["infra", "backend"])).toEqual([
      "backend",
      "infra",
      "refactor",
      "reviewer",
      "scribe",
      "test",
    ]);
    const cfg = defaultV3Config(["infra", "backend"]);
    expect(new Set(cfg.workflow_instances.map((i) => i.name))).toEqual(
      new Set(["infra", "backend", "test", "reviewer", "refactor", "scribe"])
    );
    expect(cfg.workflows).toHaveLength(6);
  });

  it("keeps seededAgentNames and the seeded instances in agreement for all three chains", () => {
    for (const chain of [[], ["infra"], ["infra", "backend"]]) {
      const cfg = defaultV3Config(chain);
      expect(new Set(seededAgentNames(chain))).toEqual(new Set(cfg.workflow_instances.map((i) => i.name)));
    }
  });
});
