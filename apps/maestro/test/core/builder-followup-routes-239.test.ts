// `239`: the three condition routes every builder on a workflow's success path gets (builder -> test
// PARTIAL, scribe -> builder PARTIAL, builder -> reviewer re-review). Covers the seed (which workflows
// carry them, with which exact labels), the handoff details of each new edge through the three tiers,
// the bound each body states, and that no route can loop without one.

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { defaultV3Config } from "../../src/core/seed.js";
import {
  BUILDER_RE_REVIEW_LABEL,
  SCRIBE_BUILDER_PARTIAL_LABEL,
  builderFollowupRoutes,
  builderTestPartialLabel,
} from "../../src/core/builder-followup-routes.js";
import { handoffRoutes } from "../../src/core/handoff-routes.js";
import { SEED_HANDOFFS, PRIOR_SEEDS, isSeededHandoff } from "../../src/core/handoff-seeds.js";
import { resolveHandoff } from "../../src/core/handoff-resolution.js";
import { resolvedRoutesFrom } from "../../src/core/handoffs.js";
import { writeConfig } from "../../src/core/config.js";
import { syncProjectHandoffs } from "../../src/core/handoff-sync.js";
import type { MaestroWorkflowV3 } from "../../src/core/types.js";

let tmp: string;
let n = 0;

beforeAll(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "builder-routes-239-"));
});
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

const ONE = ["backend"];
const TWO = ["backend", "frontend"];
const INFRA_ONLY = ["infra"];
const MULTI_KINDS = [ONE, TWO, ["backend", "frontend", "mobile"]];

const isNew = (label: string) =>
  label === BUILDER_RE_REVIEW_LABEL ||
  label === SCRIBE_BUILDER_PARTIAL_LABEL ||
  label.startsWith(SCRIBE_BUILDER_PARTIAL_LABEL + " (") ||
  label.startsWith("PARTIAL: a test file or test run the ");

const condEdges = (w: MaestroWorkflowV3) => w.edges.filter((e) => e.kind === "condition");

describe("239: the seed carries the three edges per builder with the exact labels", () => {
  it("one builder: builder -> test, builder -> reviewer and scribe -> builder, labelled exactly as the ticket names them", () => {
    const cfg = defaultV3Config(ONE);
    for (const name of ["default", "tdd"]) {
      const w = cfg.workflows.find((x) => x.name === name)!;
      expect(w.edges).toContainEqual(
        expect.objectContaining({
          from: "backend",
          to: "test",
          kind: "condition",
          label: "PARTIAL: a test file or test run the backend could not write or make",
        })
      );
      expect(w.edges).toContainEqual(
        expect.objectContaining({
          from: "backend",
          to: "reviewer",
          kind: "condition",
          label: "a fix asked for after the review (by reviewer, refactor or scribe) is done: re-review",
        })
      );
      expect(w.edges).toContainEqual(
        expect.objectContaining({
          from: "scribe",
          to: "backend",
          kind: "condition",
          label: "PARTIAL: a code change or published plugin doc the scribe may not make",
        })
      );
      expect(condEdges(w).filter((e) => isNew(e.label ?? ""))).toHaveLength(3);
    }
  });

  it("two and three builders: each builder gets its own pair, and the scribe's label ends with ' (<builder>)'", () => {
    for (const impl of [TWO, MULTI_KINDS[2]]) {
      const cfg = defaultV3Config(impl);
      for (const name of ["default", "tdd"]) {
        const w = cfg.workflows.find((x) => x.name === name)!;
        for (const b of impl) {
          expect(w.edges).toContainEqual(
            expect.objectContaining({
              from: b,
              to: "test",
              label: `PARTIAL: a test file or test run the ${b} could not write or make`,
            })
          );
          expect(w.edges).toContainEqual(
            expect.objectContaining({ from: b, to: "reviewer", label: BUILDER_RE_REVIEW_LABEL })
          );
          expect(w.edges).toContainEqual(
            expect.objectContaining({
              from: "scribe",
              to: b,
              kind: "condition",
              label: `${SCRIBE_BUILDER_PARTIAL_LABEL} (${b})`,
            })
          );
        }
        expect(condEdges(w).filter((e) => isNew(e.label ?? ""))).toHaveLength(3 * impl.length);
      }
    }
  });

  it("the scribe's label is exactly the ticket's bare label when there is one builder, never a suffixed one", () => {
    const w = defaultV3Config(ONE).workflows.find((x) => x.name === "default")!;
    const scribeEdges = w.edges.filter((e) => e.from === "scribe" && e.to === "backend");
    expect(scribeEdges.map((e) => e.label)).toEqual([SCRIBE_BUILDER_PARTIAL_LABEL]);
    expect(builderFollowupRoutes(ONE).find((r) => r.from === "scribe")!.label).toBe(
      "PARTIAL: a code change or published plugin doc the scribe may not make"
    );
  });

  it("the routes keep one scribe label per builder, so handoffRoutes reaches every builder", () => {
    const cfg = defaultV3Config(TWO);
    const routes = handoffRoutes(cfg.workflows, cfg.workflow_instances);
    const scribeLabels = routes.filter((r) => r.sender === "scribe" && r.receiver !== "test").map((r) => r.label);
    expect(new Set(scribeLabels).size).toBe(scribeLabels.length);
    expect(routes).toContainEqual({
      sender: "scribe",
      receiver: "frontend",
      label: `${SCRIBE_BUILDER_PARTIAL_LABEL} (frontend)`,
    });
    expect(routes).toContainEqual({
      sender: "scribe",
      receiver: "backend",
      label: `${SCRIBE_BUILDER_PARTIAL_LABEL} (backend)`,
    });
  });

  it("no workflow without the steps carries the new edges: Tests, the Refactor, Documentation and Review workflows, and the infra-only profile", () => {
    for (const impl of [ONE, TWO, INFRA_ONLY]) {
      const cfg = defaultV3Config(impl);
      for (const w of cfg.workflows) {
        const ids = w.nodes.map((nd) => nd.id);
        const hasSteps = ids.includes("scribe") && ids.includes("test") && impl.some((b) => ids.includes(b));
        const newEdges = w.edges.filter((e) => isNew(e.label ?? ""));
        if (impl !== INFRA_ONLY && (w.name === "default" || w.name === "tdd")) {
          expect(hasSteps, `${w.name} ${impl.join("+")}`).toBe(true);
          continue;
        }
        // The Tests workflow keeps the builder as a side node, off the success path; the infra-only
        // profile's "default" workflow has an infra step but no test step. Neither gets a route.
        expect(newEdges, `${w.name} (${impl.join("+")})`).toHaveLength(0);
      }
    }
  });

  it("the infra-only profile's workflow has no builder -> test or scribe -> builder condition edge", () => {
    const cfg = defaultV3Config(INFRA_ONLY);
    for (const w of cfg.workflows) {
      expect(
        w.edges.filter((e) => isNew(e.label ?? "")),
        w.name
      ).toHaveLength(0);
    }
  });

  it("no seeded label contains the reserved hand-off word 'blocked' (it means stop for the user)", () => {
    for (const impl of [ONE, TWO, MULTI_KINDS[2], INFRA_ONLY]) {
      const cfg = defaultV3Config(impl);
      for (const w of cfg.workflows) {
        for (const e of w.edges) {
          expect(e.label ?? "", `${w.name} ${e.from}->${e.to}`).not.toMatch(/blocked/i);
        }
      }
    }
    for (const r of builderFollowupRoutes(TWO)) expect(r.label).not.toMatch(/blocked/i);
  });

  it("the label helpers spell the ticket's labels exactly", () => {
    expect(builderTestPartialLabel("frontend")).toBe(
      "PARTIAL: a test file or test run the frontend could not write or make"
    );
    expect(SCRIBE_BUILDER_PARTIAL_LABEL).toBe("PARTIAL: a code change or published plugin doc the scribe may not make");
    expect(BUILDER_RE_REVIEW_LABEL).toBe(
      "a fix asked for after the review (by reviewer, refactor or scribe) is done: re-review"
    );
  });
});

describe("239: each new edge has handoff details, resolved through the three tiers", () => {
  const ids = (impl: string[]) => impl.flatMap((b) => [`${b}/test`, `${b}/reviewer`, `scribe/${b}`]);

  it("every builder pair the new routes use has a bundled seed body", () => {
    for (const impl of MULTI_KINDS) {
      for (const id of ids(impl)) {
        expect(isSeededHandoff(id), id).toBe(true);
        expect(SEED_HANDOFFS[id].length, id).toBeGreaterThan(0);
      }
    }
  });

  it("each seed body is valid JSON inside its fence", () => {
    for (const impl of MULTI_KINDS) {
      for (const id of ids(impl)) {
        const body = SEED_HANDOFFS[id];
        const json = JSON.parse(body.replace(/^```json\n/, "").replace(/\n```$/, ""));
        expect(json, id).toBeTypeOf("object");
      }
    }
  });

  it("the three tiers: project file wins, then the global store, then the bundled seed", () => {
    for (const id of ids(TWO)) {
      expect(resolveHandoff(id, "mine", { content: "global", version: 1 })).toMatchObject({
        source: "project",
        content: "mine",
      });
      expect(resolveHandoff(id, null, { content: "global", version: 1 })).toMatchObject({
        source: "global",
        content: "global",
      });
      expect(resolveHandoff(id, null, null)).toMatchObject({ source: "seed", content: SEED_HANDOFFS[id] });
    }
  });

  it("a project seeded from defaultV3Config resolves each new route with its bundled body, and install writes each file", () => {
    for (const impl of [ONE, TWO]) {
      const root = path.join(tmp, `proj${n++}`);
      const db = path.join(tmp, `db${n}.sqlite`);
      fs.mkdirSync(root, { recursive: true });
      writeConfig(root, defaultV3Config(impl));
      const builderRoutes = resolvedRoutesFrom(root, "backend", db);
      const test = builderRoutes.find((r) => r.receiver === "test" && r.label.startsWith("PARTIAL: a test file"))!;
      const review = builderRoutes.find((r) => r.receiver === "reviewer" && r.label === BUILDER_RE_REVIEW_LABEL)!;
      expect(test, "backend -> test route").toMatchObject({ handoffId: "backend/test" });
      expect(review, "backend -> reviewer route").toMatchObject({ handoffId: "backend/reviewer" });
      expect(test.content).toBe(SEED_HANDOFFS["backend/test"]);
      expect(review.content).toBe(SEED_HANDOFFS["backend/reviewer"]);

      for (const b of impl) {
        const scribeRoute = resolvedRoutesFrom(root, "scribe", db).find(
          (r) => r.receiver === b && r.label.startsWith(SCRIBE_BUILDER_PARTIAL_LABEL)
        )!;
        expect(scribeRoute, `scribe -> ${b}`).toMatchObject({ handoffId: `scribe/${b}` });
        expect(scribeRoute.content).toBe(SEED_HANDOFFS[`scribe/${b}`]);
      }

      syncProjectHandoffs(root, db);
      for (const id of ids(impl)) {
        const [sender, receiver] = id.split("/");
        const written = fs.readFileSync(path.join(root, ".claude", "handoffs", sender, `${receiver}.md`), "utf8");
        expect(written.trimEnd(), id).toBe(SEED_HANDOFFS[id]);
      }
    }
  });
});

describe("239: each new body states its bound", () => {
  it("builder -> test: the PARTIAL label is used at most once per task, and a second need goes to notHandled", () => {
    for (const b of MULTI_KINDS[2]) {
      const body = SEED_HANDOFFS[`${b}/test`];
      expect(body, b).toContain("at most once per task");
      expect(body, b).toContain('"partialRequest"');
      expect(body, b).toContain("notHandled");
    }
    expect(SEED_HANDOFFS["infra/test"]).toContain("at most once per task");
    expect(SEED_HANDOFFS["infra/test"]).toContain('"partialRequest"');
  });

  it("builder -> reviewer: one re-review per request, and never without a new request", () => {
    for (const b of ["backend", "frontend", "mobile", "infra"]) {
      const body = SEED_HANDOFFS[`${b}/reviewer`];
      expect(body, b).toContain('"fixes_requested_after_review"');
      expect(body, b).toContain("One re-review per request");
      expect(body, b).toContain("never use that label");
    }
  });

  it("scribe -> builder: the PARTIAL route is used once per task, with the same rule as scribe -> test", () => {
    for (const b of ["backend", "frontend", "mobile", "infra"]) {
      const body = SEED_HANDOFFS[`scribe/${b}`];
      expect(body, b).toContain("changes_needed");
      expect(body, b).toContain("once per task");
    }
  });
});

describe("239: no new edge can loop without a bound", () => {
  // The success-path reach of a node, to show that a route back is taken only by a labelled edge.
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

  it("in default and tdd, no success path leads from the scribe or the reviewer back to a builder or test", () => {
    for (const impl of [ONE, TWO]) {
      for (const name of ["default", "tdd"]) {
        const w = defaultV3Config(impl).workflows.find((x) => x.name === name)!;
        const label = `${name} (${impl.join("+")})`;
        for (const b of impl) {
          expect(successReach(w, "scribe").has(b), label).toBe(false);
          expect(successReach(w, "reviewer").has(b), label).toBe(false);
          expect(successReach(w, "scribe").has("test"), label).toBe(false);
        }
      }
    }
  });

  it("every new route back is a condition edge, and each route's body carries its bound", () => {
    for (const impl of [ONE, TWO]) {
      for (const name of ["default", "tdd"]) {
        const w = defaultV3Config(impl).workflows.find((x) => x.name === name)!;
        for (const b of impl) {
          const back = w.edges.filter(
            (e) => e.from === b && (e.to === "test" || e.to === "reviewer") && isNew(e.label ?? "")
          );
          expect(back, `${name} ${b}`).toHaveLength(2);
          for (const e of back) expect(e.kind).toBe("condition");
          const scribeBack = w.edges.filter((e) => e.from === "scribe" && e.to === b && isNew(e.label ?? ""));
          expect(scribeBack, `${name} scribe->${b}`).toHaveLength(1);
          expect(scribeBack[0].kind).toBe("condition");
        }
      }
    }
  });
});

describe("239: the previous bodies are kept as prior seeds", () => {
  it("scribe/test: the 'once per run' body is a prior seed, and the current body says 'once per task'", () => {
    expect(SEED_HANDOFFS["scribe/test"]).toContain("at most once per task");
    const priors = PRIOR_SEEDS["scribe/test"] ?? [];
    expect(priors.some((p) => p.includes("at most once per run"))).toBe(true);
    expect(priors).not.toContain(SEED_HANDOFFS["scribe/test"]);
  });

  it("builder and scribe routes that have no earlier body have no prior seed to keep", () => {
    expect(PRIOR_SEEDS["scribe/backend"] ?? []).toHaveLength(0);
    expect(PRIOR_SEEDS["backend/test"]?.length ?? 0).toBeGreaterThan(0);
  });
});

describe("239: the bound of a builder's PARTIAL route is the wording in the handoff details", () => {
  it("the request field names the label and the bound together", () => {
    const body = SEED_HANDOFFS["frontend/test"];
    expect(body).toContain("Use that label at most once per task");
  });
});
