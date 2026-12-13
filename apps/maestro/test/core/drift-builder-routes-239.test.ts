// `239`: the drift check offers the three builder routes (builder -> test, scribe -> builder,
// builder -> reviewer) to a project that lacks them, names them the way it names the scribe -> test
// route, offers nothing to a project that has them, and never writes maestro.json.

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { pinnedEnv } from "../helpers/env.js";
import { defaultV3Config } from "../../src/core/seed.js";
import { SCRIBE_TEST_FOLLOWUP_LABEL } from "../../src/core/scribe-test-label.js";
import { BUILDER_RE_REVIEW_LABEL, SCRIBE_BUILDER_PARTIAL_LABEL } from "../../src/core/builder-followup-routes.js";
import { runScript } from "../helpers/run-script.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT = path.resolve(here, "../../../../plugins/maestro/scripts/maestro-workflow-drift.cjs");

let tmp: string;
let home: string;
let n = 0;

beforeAll(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "drift-239-"));
  home = path.join(tmp, "home");
  fs.mkdirSync(path.join(home, ".claude"), { recursive: true });
});
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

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
type Edge = { from: string; to: string; kind: string; label?: string };
type Wf = { name: string; nodes: { id: string; [k: string]: unknown }[]; edges: Edge[] };

const seeded = (impl: string[]) => JSON.parse(JSON.stringify(defaultV3Config(impl))) as { workflows: Wf[] };

const writeProject = (cfg: unknown): { root: string; file: string } => {
  const root = path.join(tmp, `d${n++}`);
  fs.mkdirSync(path.join(root, ".claude"), { recursive: true });
  const file = path.join(root, ".claude", "maestro.json");
  fs.writeFileSync(file, JSON.stringify(cfg));
  return { root, file };
};

const run = (cfg: unknown): { out: Out; file: string; before: string; after: string } => {
  const { root, file } = writeProject(cfg);
  const before = fs.readFileSync(file, "utf8");
  const res = runScript([SCRIPT, root], { encoding: "utf8", env: pinnedEnv(home) });
  expect(res.status).toBe(0);
  const after = fs.readFileSync(file, "utf8");
  return { out: JSON.parse(res.stdout) as Out, file, before, after };
};

const offered = (o: Out) => o.workflows.filter((w) => w.offers.length > 0).map((w) => w.name);
const offersOf = (o: Out, name: string) => o.workflows.find((w) => w.name === name)?.offers ?? [];

/** Drop the 239 routes (builder -> test, builder -> reviewer, scribe -> builder), as an older seed had them. */
const dropNewRoutes = (w: Wf) => {
  w.edges = w.edges.filter((e) => {
    const isBuilderRoute =
      e.kind === "condition" &&
      (e.label === BUILDER_RE_REVIEW_LABEL || e.label?.startsWith("PARTIAL: a test file or test run the "));
    const isScribeBuilder = e.kind === "condition" && e.label?.startsWith(SCRIBE_BUILDER_PARTIAL_LABEL);
    return !(isBuilderRoute || isScribeBuilder);
  });
};

describe("239: a seed-current project is offered none of the builder routes", () => {
  it("one builder: nothing offered, verdicts identical, the summary and report say nothing about the routes", () => {
    const { out } = run(seeded(["backend"]));
    expect(offered(out)).toEqual([]);
    expect(out.workflows.every((w) => w.verdict === "identical")).toBe(true);
    expect(out.summary).not.toContain(SCRIBE_BUILDER_PARTIAL_LABEL);
    expect(out.summary).not.toContain(BUILDER_RE_REVIEW_LABEL);
    expect(out.report.join("\n")).not.toContain("Offer:");
  });

  it("two builders: nothing offered either", () => {
    const { out } = run(seeded(["backend", "frontend"]));
    expect(offered(out)).toEqual([]);
  });
});

describe("239: an older project (no builder routes) is offered the three routes per builder, in each workflow that has them", () => {
  it("one builder: default and tdd are offered the three routes, the Tests workflow is not", () => {
    const cfg = seeded(["backend"]);
    for (const w of cfg.workflows) dropNewRoutes(w);
    const { out } = run(cfg);
    expect(offered(out).sort()).toEqual(["default", "tdd"]);
    const routes = offersOf(out, "default")
      .map((o) => o.route)
      .sort();
    expect(routes).toEqual(["backend -> reviewer", "backend -> test", "scribe -> backend"]);
    const labels = offersOf(out, "default")
      .map((o) => o.label)
      .sort();
    expect(labels).toEqual(
      [
        BUILDER_RE_REVIEW_LABEL,
        "PARTIAL: a test file or test run the backend could not write or make",
        SCRIBE_BUILDER_PARTIAL_LABEL,
      ].sort()
    );
    for (const o of offersOf(out, "default")) expect(o.text).toContain(o.label);
    expect(out.workflows.find((w) => w.name === "default")!.verdict).toBe("differs");
    expect(out.summary).toContain(SCRIBE_BUILDER_PARTIAL_LABEL);
    expect(out.report.join("\n")).toContain("Offer:");
  });

  it("two builders: each builder's routes are offered, and the scribe's offer names its builder", () => {
    const cfg = seeded(["backend", "frontend"]);
    for (const w of cfg.workflows) dropNewRoutes(w);
    const { out } = run(cfg);
    const scribeOffers = offersOf(out, "tdd").filter((o) => o.route.startsWith("scribe"));
    expect(scribeOffers.map((o) => o.label).sort()).toEqual([
      `${SCRIBE_BUILDER_PARTIAL_LABEL} (backend)`,
      `${SCRIBE_BUILDER_PARTIAL_LABEL} (frontend)`,
    ]);
    expect(offersOf(out, "tdd").filter((o) => o.route.endsWith("-> reviewer")).length).toBe(2);
    expect(offersOf(out, "tdd").filter((o) => o.route.endsWith("-> test") && o.route !== "scribe -> test").length).toBe(
      2
    );
  });

  it("the older project's offers never name the 'blocked' word", () => {
    const cfg = seeded(["backend", "frontend"]);
    for (const w of cfg.workflows) dropNewRoutes(w);
    const { out } = run(cfg);
    expect(out.summary).not.toMatch(/blocked/i);
    for (const w of out.workflows) for (const o of w.offers) expect(o.label).not.toMatch(/blocked/i);
  });

  it("the scribe -> test offer from the 227 route is still made alongside, and is not confused with the new ones", () => {
    const cfg = seeded(["backend"]);
    for (const w of cfg.workflows) {
      dropNewRoutes(w);
      w.edges = w.edges.filter((e) => !(e.from === "scribe" && e.to === "test"));
    }
    const { out } = run(cfg);
    const defaultOffers = offersOf(out, "default").map((o) => o.label);
    expect(defaultOffers).toContain(SCRIBE_TEST_FOLLOWUP_LABEL);
    expect(defaultOffers).toContain(SCRIBE_BUILDER_PARTIAL_LABEL);
  });
});

describe("239: a hand-edited project", () => {
  it("a project that reworded one of the new labels keeps its own edge and is not offered another", () => {
    const cfg = seeded(["backend"]);
    const def = cfg.workflows.find((w) => w.name === "default")!;
    def.edges.find((e) => e.from === "scribe" && e.to === "backend")!.label = "my own wording";
    const { out } = run(cfg);
    expect(offersOf(out, "default").map((o) => o.route)).not.toContain("scribe -> backend");
    expect(out.workflows.find((w) => w.name === "default")!.verdict).toBe("differs");
  });

  it("a project that has one builder's routes is offered only the other builder's three routes", () => {
    const cfg = seeded(["backend", "frontend"]);
    for (const w of cfg.workflows) {
      w.edges = w.edges.filter((e) => {
        const isFrontend =
          (e.kind === "condition" && e.label?.startsWith("PARTIAL: a test file or test run the frontend")) ||
          (e.kind === "condition" && e.label === BUILDER_RE_REVIEW_LABEL && e.from === "frontend") ||
          (e.kind === "condition" && e.from === "scribe" && e.to === "frontend");
        return !isFrontend;
      });
    }
    const { out } = run(cfg);
    const offers = offersOf(out, "default").map((o) => o.route);
    expect(offers.sort()).toEqual(["frontend -> reviewer", "frontend -> test", "scribe -> frontend"]);
  });

  it("a project with the builder routes in default but not tdd is offered them in tdd only", () => {
    const cfg = seeded(["backend"]);
    const tdd = cfg.workflows.find((w) => w.name === "tdd")!;
    dropNewRoutes(tdd);
    const { out } = run(cfg);
    expect(offered(out)).toEqual(["tdd"]);
  });
});

describe("239: the drift check never applies the routes", () => {
  it("running the check leaves maestro.json byte-for-byte as it was, for an older project", () => {
    const cfg = seeded(["backend", "frontend"]);
    for (const w of cfg.workflows) dropNewRoutes(w);
    const { out, before, after } = run(cfg);
    expect(offered(out).length).toBeGreaterThan(0);
    expect(after).toBe(before);
  });

  it("the offer text says nothing was changed", () => {
    const cfg = seeded(["backend"]);
    for (const w of cfg.workflows) dropNewRoutes(w);
    const { out } = run(cfg);
    for (const o of offersOf(out, "default")) expect(o.text).toContain("nothing was changed");
  });
});
