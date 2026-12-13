// `227`: the scribe -> test route's handoff details (three tiers), the bound on its loop, and the
// drift check's offer. Task 183 already put the route and its label in the seeds and tested that
// every seeded workflow with both steps has it, so that is not repeated here.

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { pinnedEnv } from "../helpers/env.js";
import { defaultV3Config } from "../../src/core/seed.js";
import { SCRIBE_TEST_FOLLOWUP_LABEL } from "../../src/core/scribe-test-label.js";
import { handoffRoutes } from "../../src/core/handoff-routes.js";
import { SEED_HANDOFFS, isSeededHandoff } from "../../src/core/handoff-seeds.js";
import { resolveHandoff } from "../../src/core/handoff-resolution.js";
import { resolvedRoutesFrom } from "../../src/core/handoffs.js";
import { writeConfig } from "../../src/core/config.js";
import { syncProjectHandoffs } from "../../src/core/handoff-sync.js";
import type { MaestroWorkflowV3 } from "../../src/core/types.js";
import { runScript } from "../helpers/run-script.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT = path.resolve(here, "../../../../plugins/maestro/scripts/maestro-workflow-drift.cjs");

let tmp: string;
let home: string;
let n = 0;

beforeAll(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "scribe-test-227-"));
  home = path.join(tmp, "home");
  fs.mkdirSync(path.join(home, ".claude"), { recursive: true });
});
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

const IMPLS = [["backend"], ["backend", "frontend"]];
const withBoth = (cfg: ReturnType<typeof defaultV3Config>) =>
  cfg.workflows.filter((w) => {
    const ids = w.nodes.map((nd) => nd.id);
    return ids.includes("scribe") && ids.includes("test");
  });

describe("227: the scribe -> test handoff details", () => {
  it("every seeded config's scribe -> test route is addressed by one seeded handoff id", () => {
    for (const impl of IMPLS) {
      const cfg = defaultV3Config(impl);
      const routes = handoffRoutes(cfg.workflows, cfg.workflow_instances);
      expect(routes).toContainEqual({ sender: "scribe", receiver: "test", label: SCRIBE_TEST_FOLLOWUP_LABEL });
    }
    expect(isSeededHandoff("scribe/test")).toBe(true);
  });

  it("no seeded workflow that lacks a scribe or a test step carries the scribe -> test route", () => {
    for (const impl of IMPLS) {
      const cfg = defaultV3Config(impl);
      for (const w of cfg.workflows) {
        const ids = w.nodes.map((nd) => nd.id);
        if (ids.includes("scribe") && ids.includes("test")) continue;
        const scribeToTest = w.edges.filter((e) => e.from === "scribe" && e.to === "test");
        expect(scribeToTest, w.name).toHaveLength(0);
      }
    }
  });

  it("the seeded body is valid JSON, names the test edit, and caps the route at once per task", () => {
    const body = SEED_HANDOFFS["scribe/test"];
    const json = JSON.parse(body.replace(/^```json\n/, "").replace(/\n```$/, ""));
    expect(Object.keys(json)).toContain("test_edits_needed");
    expect(body).toContain("at most once per task");
  });

  it("resolves through the three tiers: project file, then global store, then bundled seed", () => {
    const id = "scribe/test";
    expect(resolveHandoff(id, "mine", { content: "global", version: 1 })).toMatchObject({
      source: "project",
      content: "mine",
    });
    expect(resolveHandoff(id, null, { content: "global", version: 1 })).toMatchObject({
      source: "global",
      content: "global",
    });
    expect(resolveHandoff(id, null, null)).toMatchObject({ source: "seed", content: SEED_HANDOFFS[id] });
  });

  it("a project seeded from defaultV3Config resolves the route with a body, and install writes the file", () => {
    const root = path.join(tmp, `proj${n++}`);
    const db = path.join(tmp, `db${n}.sqlite`);
    fs.mkdirSync(root, { recursive: true });
    writeConfig(root, defaultV3Config(["backend"]));
    const route = resolvedRoutesFrom(root, "scribe", db).find((r) => r.label === SCRIBE_TEST_FOLLOWUP_LABEL)!;
    expect(route).toMatchObject({ receiver: "test", handoffId: "scribe/test" });
    expect(route.content).toBe(SEED_HANDOFFS["scribe/test"]);
    syncProjectHandoffs(root, db);
    expect(fs.readFileSync(path.join(root, ".claude", "handoffs", "scribe", "test.md"), "utf8").trimEnd()).toBe(
      SEED_HANDOFFS["scribe/test"]
    );
  });
});

// The loop is bounded because (1) no seeded workflow lets the scribe reach @test by success edges, so
// the only way back is the one labelled condition edge the scribe chooses to end with, (2) @test then
// continues down its normal success path to the scribe again, and (3) the handoff details tell the
// scribe to use the route at most once per task (above). The runtime has no per-edge counter.
describe("227: the scribe -> test route cannot loop without a bound", () => {
  const successReach = (w: MaestroWorkflowV3, from: string): Set<string> => {
    const seen = new Set<string>();
    const stack = [from];
    while (stack.length) {
      const cur = stack.pop()!;
      for (const e of w.edges) {
        if (e.from === cur && e.kind === "success" && !seen.has(e.to)) {
          seen.add(e.to);
          stack.push(e.to);
        }
      }
    }
    return seen;
  };

  it("in every seeded workflow with both steps, scribe runs after test and has no success path back to it", () => {
    for (const impl of IMPLS) {
      const ws = withBoth(defaultV3Config(impl));
      expect(ws.length).toBeGreaterThan(0);
      for (const w of ws) {
        const label = `${w.name} (${impl.join("+")})`;
        expect(successReach(w, "test").has("scribe"), label).toBe(true);
        expect(successReach(w, "scribe").has("test"), label).toBe(false);
        const back = w.edges.filter((e) => e.from === "scribe" && e.to === "test");
        expect(back, label).toHaveLength(1);
        expect(back[0].kind).toBe("condition");
        expect(back[0].label).toBe(SCRIBE_TEST_FOLLOWUP_LABEL);
      }
    }
  });
});

describe("227: the drift check offers the route only to a project that lacks it", () => {
  interface Offer {
    route: string;
    label: string;
    text: string;
  }
  interface Out {
    checked: boolean;
    summary: string;
    workflows: { name: string; verdict: string; offers: Offer[] }[];
    report: string[];
  }
  type Wf = {
    name: string;
    nodes: { id: string }[];
    edges: { from: string; to: string; kind: string; label?: string }[];
  };

  const seeded = () => JSON.parse(JSON.stringify(defaultV3Config(["backend"]))) as { workflows: Wf[] };
  const run = (cfg: unknown): Out => {
    const root = path.join(tmp, `d${n++}`);
    fs.mkdirSync(path.join(root, ".claude"), { recursive: true });
    fs.writeFileSync(path.join(root, ".claude", "maestro.json"), JSON.stringify(cfg));
    const res = runScript([SCRIPT, root], { encoding: "utf8", env: pinnedEnv(home) });
    expect(res.status).toBe(0);
    return JSON.parse(res.stdout) as Out;
  };
  const offered = (o: Out) => o.workflows.filter((w) => w.offers.length > 0).map((w) => w.name);
  const dropRoute = (w: Wf) => {
    w.edges = w.edges.filter((e) => !(e.from === "scribe" && e.to === "test"));
  };

  it("a seed-current project is offered nothing, and the summary says nothing about the route", () => {
    const out = run(seeded());
    expect(offered(out)).toEqual([]);
    expect(out.workflows.every((w) => w.verdict === "identical")).toBe(true);
    expect(out.summary).not.toContain(SCRIBE_TEST_FOLLOWUP_LABEL);
    expect(out.report.join("\n")).not.toContain("Offer:");
  });

  it("a project forked from an older seed (no route) is offered it in each workflow that has both steps", () => {
    const cfg = seeded();
    for (const w of cfg.workflows) dropRoute(w);
    const out = run(cfg);
    expect(offered(out).sort()).toEqual(["Tests", "default", "tdd"]);
    const offer = out.workflows.find((w) => w.name === "default")!.offers[0];
    expect(offer.label).toBe(SCRIBE_TEST_FOLLOWUP_LABEL);
    expect(offer.text).toContain(SCRIBE_TEST_FOLLOWUP_LABEL);
    expect(out.workflows.find((w) => w.name === "default")!.verdict).toBe("differs");
    expect(out.summary).toContain(SCRIBE_TEST_FOLLOWUP_LABEL);
    expect(out.report.join("\n")).toContain("Offer:");
  });

  it("only the workflow that lacks the route is offered it", () => {
    const cfg = seeded();
    dropRoute(cfg.workflows.find((w) => w.name === "tdd")!);
    expect(offered(run(cfg))).toEqual(["tdd"]);
  });

  it("a hand-edited project that reworded the route's label keeps its own edge and is not offered another", () => {
    const cfg = seeded();
    const def = cfg.workflows.find((w) => w.name === "default")!;
    def.edges.find((e) => e.from === "scribe" && e.to === "test")!.label = "my own wording";
    const out = run(cfg);
    expect(offered(out)).toEqual([]);
    expect(out.workflows.find((w) => w.name === "default")!.verdict).toBe("differs");
  });

  it("a hand-added custom workflow with both steps is offered it; one with the edge, or lacking a step, is not", () => {
    const mk = (name: string, ids: string[], withEdge: boolean): Wf => ({
      name,
      nodes: ids.map((id) => ({ id, type: "agent", instance: id })),
      edges: [
        ...ids.slice(1).map((id, i) => ({ from: ids[i], to: id, kind: "success" })),
        ...(withEdge ? [{ from: "scribe", to: "test", kind: "condition", label: "x" }] : []),
      ],
    });
    const cfg = seeded();
    cfg.workflows.push(
      mk("Custom-both", ["test", "scribe"], false),
      mk("Custom-has", ["test", "scribe"], true),
      mk("Custom-no-test", ["reviewer", "scribe"], false),
      mk("Custom-no-scribe", ["test", "reviewer"], false)
    );
    expect(offered(run(cfg))).toEqual(["Custom-both"]);
  });

  it("a workflow with a scribe that runs before the test step is offered it too (the seeds never have this shape)", () => {
    const cfg = seeded();
    cfg.workflows.push({
      name: "Scribe-first",
      nodes: [
        { id: "scribe", type: "agent", instance: "scribe" } as Wf["nodes"][number],
        { id: "test", type: "agent", instance: "test" } as Wf["nodes"][number],
      ],
      edges: [{ from: "scribe", to: "test", kind: "success" }],
    });
    // A success edge is not the condition route, so the offer stands.
    expect(offered(run(cfg))).toEqual(["Scribe-first"]);
  });
});
