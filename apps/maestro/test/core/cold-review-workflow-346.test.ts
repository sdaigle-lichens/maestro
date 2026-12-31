// `346`: the Backend workflow's cold review step, read from the project's real .claude/maestro.json and the real
// fork record and hand-off templates in this worktree. No fixture: the checks are on what ships in the repo.

import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { duplicateAgentTypes } from "../../src/core/config-validate.js";
import { forkTemplateOf } from "../../src/core/fork-template.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(here, "../../../..");
const read = (rel: string) => fs.readFileSync(path.join(REPO, rel), "utf8");

type Edge = { from: string; to: string; kind: string; label?: string };
type Cfg = {
  workflows: { name: string; nodes: { id: string; type: string; instance?: string }[]; edges: Edge[] }[];
  workflow_instances: { name: string; agent: string; loaded_skills?: string[]; referenced_skills?: string[] }[];
};

const cfg = JSON.parse(read(".claude/maestro.json")) as Cfg;
const backend = cfg.workflows.find((w) => w.name === "Backend")!;
const edge = (from: string, to: string, kind: string) =>
  backend.edges.find((e) => e.from === from && e.to === to && e.kind === kind);

describe("the Backend workflow's cold review step (346)", () => {
  it("keeps the success path: backend, manager review, test, reviewer, scribe", () => {
    expect(edge("backend", "manager_review-1", "success")).toBeDefined();
    expect(edge("manager_review-1", "test", "success")).toBeDefined();
    expect(edge("test", "reviewer", "success")).toBeDefined();
    expect(edge("reviewer", "scribe", "success")).toBeDefined();
    expect(
      backend.edges.some((e) => e.from === "manager_review-1" && e.to === "reviewer" && e.kind === "success")
    ).toBe(false);
  });

  it("the manager review reaches the cold review on a condition edge that names the script, first pass only", () => {
    const e = edge("manager_review-1", "reviewer--cold-review", "condition")!;
    expect(e).toBeDefined();
    expect(e.label).toContain("scripts/guard-diff-check.mjs");
    expect(e.label).toContain("cold-review");
    expect(e.label).toContain("skip");
    expect(e.label).toContain("first pass");
  });

  it("a pass from the cold review goes to test, and its FAIL goes back to backend", () => {
    expect(edge("reviewer--cold-review", "test", "success")).toBeDefined();
    expect(edge("reviewer--cold-review", "backend", "condition")?.label).toContain("FAIL");
  });

  it("backend's fix of a cold FAIL goes straight back to the cold review, with a round cap, and no manager review round", () => {
    const e = edge("backend", "reviewer--cold-review", "condition")!;
    expect(e).toBeDefined();
    expect(e.label).toContain("no manager review round");
    expect(e.label).toContain("at most two cold rounds");
    expect(
      backend.edges.some(
        (x) =>
          x.from === "backend" && x.to === "manager_review-1" && x.kind === "condition" && /cold/.test(x.label ?? "")
      )
    ).toBe(false);
  });

  it("the cold review is never a resume of the regular reviewer: no edge runs from reviewer to reviewer--cold-review", () => {
    expect(backend.edges.some((x) => x.from === "reviewer" && x.to === "reviewer--cold-review")).toBe(false);
    expect(backend.edges.some((x) => x.from === "reviewer--cold-review" && x.to === "reviewer")).toBe(false);
  });

  it("the cold review step is a node whose instance is named reviewer--cold-review", () => {
    const node = backend.nodes.find((n) => n.id === "reviewer--cold-review")!;
    expect(node.type).toBe("agent");
    expect(node.instance).toBe("reviewer--cold-review");
  });

  it("the reviewer--cold-review instance loads the review checklist and references guard-design and workers-and-landing", () => {
    const inst = cfg.workflow_instances.find((i) => i.name === "reviewer--cold-review")!;
    expect(inst.agent).toBe("reviewer--cold-review");
    expect(inst.loaded_skills).toContain("maestro-review-checklist");
    expect(inst.referenced_skills).toEqual(expect.arrayContaining(["guard-design", "workers-and-landing"]));
  });

  it("the reviewer--cold-review agent is a recorded fork of reviewer, and its agent file exists", () => {
    expect(forkTemplateOf(REPO, "reviewer--cold-review")).toEqual({ kind: "template", name: "reviewer" });
    expect(fs.existsSync(path.join(REPO, ".claude", "agents", "reviewer--cold-review.md"))).toBe(true);
  });

  it("the config validator reports no duplicate agent type", () => {
    expect(duplicateAgentTypes(cfg as never)).toEqual([]);
  });

  it("the cold review's hand-off asks only for its paths (the list and the test run file, 453), and its findings hand-off has its own file", () => {
    const toBackend = read(".claude/handoffs/backend/reviewer--cold-review.md");
    const json = /```json\n([\s\S]*?)\n```/.exec(toBackend)![1];
    expect(Object.keys(JSON.parse(json)).sort()).toEqual([
      "broken_tests",
      "diff_range",
      "direction_brief",
      "plan_review_notes",
      "task_file",
    ]);
    const toCold = read(".claude/handoffs/reviewer--cold-review/backend.md");
    expect(toCold).toContain("issues");
    expect(toCold).not.toBe(toBackend);
  });
});

describe("the default workflow's cold review step", () => {
  const def = cfg.workflows.find((w) => w.name === "default")!;
  const coldRoutes = (edges: Edge[]) =>
    edges
      .filter((e) => [e.from, e.to].includes("reviewer--cold-review"))
      .map(({ from, to, kind, label }) => ({ from, to, kind, label }));

  it("has the same cold review routes as the Backend workflow", () => {
    expect(coldRoutes(def.edges)).toHaveLength(4);
    expect(coldRoutes(def.edges)).toEqual(coldRoutes(backend.edges));
    expect(def.nodes.find((n) => n.id === "reviewer--cold-review")?.instance).toBe("reviewer--cold-review");
  });

  it("keeps the manager review's success edge to test, taken when the check prints skip", () => {
    expect(def.edges.some((e) => e.from === "manager_review-1" && e.to === "test" && e.kind === "success")).toBe(true);
  });
});
