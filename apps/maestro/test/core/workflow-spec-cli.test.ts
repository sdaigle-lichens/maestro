// CLI-level coverage for `plugins/maestro/scripts/maestro-workflow-spec.cjs` — the only part of
// the create-workflow/update-workflow mechanism that touches the filesystem. Spawned as a REAL
// child process against a scratch fixture directory (never a copy inside `apps/maestro`'s own
// tree, and never mocking `applyWorkflowSpec` or stubbing `fs`), per task 063's write-discipline
// acceptance criteria (8 and 9 in
// `.claude/maestro-tasks/063-create-workflow-and-update-workflow-skills-over-a-workflow-spec-module.md`).

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { pinnedEnv } from "../helpers/env.js";
import { runScriptOrThrow } from "../helpers/run-script.js";

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(here, "../../../../");
const CLI = path.join(REPO_ROOT, "plugins", "maestro", "scripts", "maestro-workflow-spec.cjs");

const HANDOFFS_MARKER_SKILL_MD = [
  "---",
  "name: maestro",
  "description: orchestrator",
  "---",
  "",
  "# Maestro",
  "",
  "<!-- Maestro:STEPS:START -->",
  "Step 0 ...",
  "",
  "<!-- Maestro:HANDOFFS:START -->",
  "| Workflow | Success path |",
  "| --- | --- |",
  "| stale | @nobody |",
  "<!-- Maestro:HANDOFFS:END -->",
  "<!-- Maestro:STEPS:END -->",
  "",
  "<!-- Maestro:PRINCIPLES:START -->",
  "Principles ...",
  "<!-- Maestro:PRINCIPLES:END -->",
  "",
].join("\n");

// A config with every OTHER field populated, so a write-discipline test has something to lose if
// the CLI clobbers it.
function seedConfig() {
  return {
    version: 3,
    agents_available: ["backend", "reviewer"],
    skills_available: [],
    workflow_instances: [
      { name: "backend", agent: "backend", loaded_skills: [], referenced_skills: [] },
      { name: "reviewer", agent: "reviewer", loaded_skills: [], referenced_skills: [] },
    ],
    workflows: [
      {
        name: "existing",
        nodes: [{ id: "backend", type: "agent", instance: "backend", position: { x: 0, y: 140 } }],
        edges: [{ from: "main-session", to: "backend", kind: "success", sourceHandle: "bottom", targetHandle: "top" }],
      },
    ],
    rules: [{ id: "some-rule", scope: "project", paths: ["src/**"], origin: "project" }],
    reports: { backend: { kind: "seeded-fixture" } },
    handoffs: { "backend/reviewer": { kind: "seeded-fixture" } },
    runtimeVersion: "0.7.2",
    project_tags: ["fixture-tag"],
    start_skills: { maestro: ["confidence-check"], to_maestro_tasks: [] },
    use_maestro_tasks: true,
  };
}

let tmp: string;
let maestroJsonPath: string;
let skillMdPath: string;

function makeProject(cfg: unknown, skillMd: string | null = HANDOFFS_MARKER_SKILL_MD): void {
  fs.mkdirSync(path.dirname(maestroJsonPath), { recursive: true });
  fs.writeFileSync(maestroJsonPath, JSON.stringify(cfg, null, 2));
  if (skillMd !== null) {
    fs.mkdirSync(path.dirname(skillMdPath), { recursive: true });
    fs.writeFileSync(skillMdPath, skillMd);
  }
}

function writeSpecFile(spec: unknown): string {
  const p = path.join(tmp, "spec.json");
  fs.writeFileSync(p, JSON.stringify(spec));
  return p;
}

function runCli(args: string[]): { status: number; stdout: string; stderr: string } {
  try {
    const stdout = runScriptOrThrow([CLI, ...args, tmp], { encoding: "utf8", env: pinnedEnv(tmp) });
    return { status: 0, stdout, stderr: "" };
  } catch (err) {
    const e = err as { status: number; stdout: string; stderr: string };
    return { status: e.status ?? 1, stdout: e.stdout ?? "", stderr: e.stderr ?? "" };
  }
}

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-workflow-spec-cli-"));
  maestroJsonPath = path.join(tmp, ".claude", "maestro.json");
  skillMdPath = path.join(tmp, ".claude", "skills", "maestro", "SKILL.md");
});

afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe("maestro-workflow-spec.cjs write discipline (acceptance criterion 8)", () => {
  it("leaves every field other than the workflow slice byte-identical after a successful create", () => {
    const seeded = seedConfig();
    makeProject(seeded);
    const specPath = writeSpecFile({ name: "brand-new", steps: ["backend"] });

    const result = runCli(["create", "--spec-file", specPath]);
    expect(result.status).toBe(0);
    const summary = JSON.parse(result.stdout);
    expect(summary.ok).toBe(true);

    const after = JSON.parse(fs.readFileSync(maestroJsonPath, "utf8"));
    // The workflow slice IS expected to change.
    expect(after.workflows.some((w: { name: string }) => w.name === "brand-new")).toBe(true);
    // Everything else must be untouched — rules, start_skills, reports, handoffs, runtimeVersion,
    // project_tags, use_maestro_tasks.
    expect(after.rules).toEqual(seeded.rules);
    expect(after.start_skills).toEqual(seeded.start_skills);
    expect(after.reports).toEqual(seeded.reports);
    expect(after.handoffs).toEqual(seeded.handoffs);
    expect(after.runtimeVersion).toEqual(seeded.runtimeVersion);
    expect(after.project_tags).toEqual(seeded.project_tags);
    expect(after.use_maestro_tasks).toEqual(seeded.use_maestro_tasks);
  });

  it("re-reads the config fresh on every invocation — a change made by another writer between two CLI calls survives", () => {
    makeProject(seedConfig());
    const spec1 = writeSpecFile({ name: "first", steps: ["backend"] });
    expect(runCli(["create", "--spec-file", spec1]).status).toBe(0);

    // Simulate a second, concurrent writer (the app's /rules route, say) touching a field this
    // CLI must never revert.
    const midway = JSON.parse(fs.readFileSync(maestroJsonPath, "utf8"));
    midway.rules = [{ id: "injected-by-another-writer", scope: "project", paths: ["mid/**"], origin: "project" }];
    fs.writeFileSync(maestroJsonPath, JSON.stringify(midway, null, 2));

    const spec2 = writeSpecFile({ name: "second", steps: ["reviewer"] });
    expect(runCli(["create", "--spec-file", spec2]).status).toBe(0);

    const final = JSON.parse(fs.readFileSync(maestroJsonPath, "utf8"));
    expect(final.rules).toEqual(midway.rules);
    expect(final.workflows.map((w: { name: string }) => w.name)).toEqual(
      expect.arrayContaining(["existing", "first", "second"])
    );
  });

  it("writes nothing at all when applyWorkflowSpec returns errors, and exits non-zero", () => {
    makeProject(seedConfig());
    const before = fs.readFileSync(maestroJsonPath, "utf8");
    const beforeMtime = fs.statSync(maestroJsonPath).mtimeMs;

    // "existing" already exists — a `create` on it must be rejected outright.
    const specPath = writeSpecFile({ name: "existing", steps: ["backend"] });
    const result = runCli(["create", "--spec-file", specPath]);

    expect(result.status).not.toBe(0);
    expect(result.stderr).toMatch(/already exists/i);

    const after = fs.readFileSync(maestroJsonPath, "utf8");
    const afterMtime = fs.statSync(maestroJsonPath).mtimeMs;
    expect(after).toBe(before);
    expect(afterMtime).toBe(beforeMtime);
  });

  it("writes nothing when the spec names an unavailable agent, and exits non-zero", () => {
    makeProject(seedConfig());
    const before = fs.readFileSync(maestroJsonPath, "utf8");

    const specPath = writeSpecFile({ name: "brand-new-2", steps: ["nope-not-offered"] });
    const result = runCli(["create", "--spec-file", specPath]);

    expect(result.status).not.toBe(0);
    expect(result.stderr).toMatch(/available/i);
    expect(fs.readFileSync(maestroJsonPath, "utf8")).toBe(before);
  });
});

describe("maestro-workflow-spec.cjs post-write consequences (acceptance criterion 9)", () => {
  it("updates the orchestrator's Maestro:HANDOFFS table with a row for the new workflow", () => {
    makeProject(seedConfig());
    const specPath = writeSpecFile({ name: "documented-flow", steps: ["backend", "reviewer"] });
    const result = runCli(["create", "--spec-file", specPath]);
    expect(result.status).toBe(0);
    const summary = JSON.parse(result.stdout);
    expect(summary.render.ok).toBe(true);

    const skillMd = fs.readFileSync(skillMdPath, "utf8");
    expect(skillMd).toMatch(/^- documented-flow: /m);
    expect(skillMd).not.toMatch(/\| stale \| @nobody \|/);

    // Independently confirm the re-rendered table matches what the renderer itself would produce
    // right now (i.e. the same check the readiness hook's check-5 makes) — the table is not
    // merely present, it AGREES with the config on disk.
    const { handoffTable } = require(path.join(REPO_ROOT, "plugins/maestro/scripts/maestro-render-orchestrator.cjs"));
    const { extractRegion } = require(path.join(REPO_ROOT, "plugins/maestro/scripts/lib/maestro-skill-regions.cjs"));
    const cfgAfter = JSON.parse(fs.readFileSync(maestroJsonPath, "utf8"));
    const rendered = extractRegion(skillMd, "HANDOFFS");
    expect(rendered?.trim()).toBe(handoffTable(cfgAfter).trim());
  });

  it("updates the row for a changed (not just new) workflow on update", () => {
    makeProject(seedConfig());
    const specPath = writeSpecFile({ name: "existing", steps: ["backend", "reviewer"] });
    const result = runCli(["update", "--spec-file", specPath]);
    expect(result.status).toBe(0);

    const skillMd = fs.readFileSync(skillMdPath, "utf8");
    expect(skillMd).toMatch(/^- existing: @backend → @reviewer$/m);
  });

  it("does NOT touch runtimeVersion — a workflow write is not a runtime install/update", () => {
    // Documented judgment call (see final report): `runtimeVersion` is the one machine-owned
    // field, stamped only by installRuntime()/maestro-install.js. A workflow-spec write
    // correctly leaves it alone; check 6 of maestro-check-runtime.cjs (runtimeVersion vs the
    // installed plugin version) is orthogonal to what this CLI does and is not something this
    // write should ever cause to change.
    const seeded = seedConfig();
    makeProject(seeded);
    const specPath = writeSpecFile({ name: "brand-new-3", steps: ["backend"] });
    expect(runCli(["create", "--spec-file", specPath]).status).toBe(0);
    const after = JSON.parse(fs.readFileSync(maestroJsonPath, "utf8"));
    expect(after.runtimeVersion).toBe(seeded.runtimeVersion);
  });
});

describe("maestro-workflow-spec.cjs to-spec (read-only)", () => {
  it("prints the current spec for an existing workflow without writing anything", () => {
    makeProject(seedConfig());
    const before = fs.readFileSync(maestroJsonPath, "utf8");
    const result = runScriptOrThrow([CLI, "to-spec", "--name", "existing", tmp], {
      encoding: "utf8",
      env: pinnedEnv(tmp),
    });
    const spec = JSON.parse(result);
    expect(spec).toEqual({ name: "existing", steps: ["backend"] });
    expect(fs.readFileSync(maestroJsonPath, "utf8")).toBe(before);
  });
});

describe("maestro-workflow-spec.cjs when the handoff-table write is refused", () => {
  // A read-only SKILL.md stands in for the sandbox's EPERM/EROFS; root ignores the mode bits.
  it.skipIf(process.getuid?.() === 0)(
    "still saves the workflow and reports the render command to re-run instead of crashing",
    () => {
      makeProject(seedConfig());
      fs.chmodSync(skillMdPath, 0o444);
      const specPath = writeSpecFile({ name: "blocked-render", steps: ["backend"] });

      const result = runCli(["create", "--spec-file", specPath]);

      expect(result.status).toBe(0);
      const summary = JSON.parse(result.stdout);
      expect(summary.render).toEqual({
        ok: false,
        reason: "sandbox-blocked",
        command: "node .claude/scripts/maestro-render-orchestrator.cjs .",
      });
      const after = JSON.parse(fs.readFileSync(maestroJsonPath, "utf8"));
      expect(after.workflows.some((w: { name: string }) => w.name === "blocked-render")).toBe(true);
    }
  );
});

// ── 417: pass routes through the script ────────────────────────────────────

// The off-chain case: a reviewer reached by a labelled condition, passing on to backend.
const REVIEW_FLOW = {
  name: "review-flow",
  steps: ["backend"],
  conditions: [
    { from: "backend", to: "reviewer", label: "needs review" },
    { from: "reviewer", to: "backend", kind: "success" },
  ],
};

function flowOf(): { nodes: { id: string }[]; edges: { from: string; to: string; kind: string; label?: string }[] } {
  const cfg = JSON.parse(fs.readFileSync(maestroJsonPath, "utf8"));
  return cfg.workflows.find((w: { name: string }) => w.name === "review-flow");
}

function createReviewFlow(): void {
  makeProject(seedConfig());
  const result = runCli(["create", "--spec-file", writeSpecFile(REVIEW_FLOW)]);
  expect(result.status).toBe(0);
}

describe("maestro-workflow-spec.cjs pass routes (criterion 2 and 5)", () => {
  it("creates a pass route through the script, reads it back with to-spec, and changes nothing else", () => {
    const seeded = seedConfig();
    makeProject(seeded);
    const result = runCli(["create", "--spec-file", writeSpecFile(REVIEW_FLOW)]);

    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout).issues).toEqual([]);
    expect(flowOf().edges).toContainEqual({
      from: "reviewer",
      to: "backend",
      kind: "success",
      sourceHandle: "bottom",
      targetHandle: "top",
    });
    const after = JSON.parse(fs.readFileSync(maestroJsonPath, "utf8"));
    expect(after.rules).toEqual(seeded.rules);
    expect(after.runtimeVersion).toEqual(seeded.runtimeVersion);

    const spec = JSON.parse(
      runScriptOrThrow([CLI, "to-spec", "--name", "review-flow", tmp], { encoding: "utf8", env: pinnedEnv(tmp) })
    );
    expect(spec).toEqual(REVIEW_FLOW);
  });

  it("applies an update that keeps the pass route without any issue", () => {
    createReviewFlow();
    const result = runCli(["update", "--spec-file", writeSpecFile(REVIEW_FLOW)]);

    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout).issues).toEqual([]);
    expect(flowOf().edges).toContainEqual(
      expect.objectContaining({ from: "reviewer", to: "backend", kind: "success" })
    );
  });

  it("applies an update that leaves the pass route out, and the summary's issues name it", () => {
    createReviewFlow();
    const spec = {
      name: "review-flow",
      steps: ["backend"],
      conditions: [{ from: "backend", to: "reviewer", label: "needs review" }],
    };
    const result = runCli(["update", "--spec-file", writeSpecFile(spec)]);

    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout).issues).toEqual([
      {
        kind: "removed-pass-route",
        workflow: "review-flow",
        detail:
          'The update removed the pass route from "reviewer" to "backend" of workflow "review-flow": the spec left it out. ' +
          'To keep it, add {"from":"reviewer","to":"backend","kind":"success"} to its conditions.',
      },
    ]);
    expect(flowOf().edges.some((e) => e.from === "reviewer" && e.kind === "success")).toBe(false);
  });

  it("reports nothing when the update takes the off-path step out of the workflow", () => {
    createReviewFlow();
    const spec = { name: "review-flow", steps: ["backend"] };
    const result = runCli(["update", "--spec-file", writeSpecFile(spec)]);

    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout).issues).toEqual([]);
    expect(flowOf().nodes.some((n) => n.id === "reviewer")).toBe(false);
  });

  it("reports nothing when the update moves the route into the steps chain", () => {
    createReviewFlow();
    const spec = {
      name: "review-flow",
      steps: ["reviewer", "backend"],
      conditions: [{ from: "backend", to: "reviewer", label: "needs review" }],
    };
    const result = runCli(["update", "--spec-file", writeSpecFile(spec)]);

    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout).issues).toEqual([]);
    expect(flowOf().edges).toContainEqual(
      expect.objectContaining({ from: "reviewer", to: "backend", kind: "success" })
    );
  });
});

describe("maestro-workflow-spec.cjs refuses a bad route with a message, exit 1 and nothing written (criterion 4)", () => {
  function expectRefused(args: string[], spec: unknown, message: RegExp): void {
    const before = fs.readFileSync(maestroJsonPath, "utf8");
    const result = runCli([...args, "--spec-file", writeSpecFile(spec)]);
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(message);
    expect(fs.readFileSync(maestroJsonPath, "utf8")).toBe(before);
  }

  const cases: { name: string; conditions: unknown[]; steps?: string[]; message: RegExp }[] = [
    {
      name: "an unknown kind",
      conditions: [{ from: "backend", to: "reviewer", kind: "condition", label: "x" }],
      message: /^maestro-workflow-spec: Route "backend" to "reviewer" has an unknown kind "condition"/m,
    },
    {
      name: "a null kind",
      conditions: [{ from: "backend", to: "reviewer", kind: null, label: "x" }],
      message: /^maestro-workflow-spec: Route "backend" to "reviewer" has an unknown kind null/m,
    },
    {
      name: "a condition route without a label",
      conditions: [{ from: "backend", to: "reviewer" }],
      message: /^maestro-workflow-spec: Route "backend" to "reviewer" is a condition route and needs a label/m,
    },
    {
      name: "a condition route with a blank label",
      conditions: [{ from: "backend", to: "reviewer", label: "  " }],
      message: /^maestro-workflow-spec: Route "backend" to "reviewer" is a condition route and needs a label/m,
    },
    {
      name: "a second success route from a chain step",
      steps: ["backend", "reviewer"],
      conditions: [{ from: "backend", to: "reviewer", kind: "success" }],
      message: /^maestro-workflow-spec: Route "backend" to "reviewer" is a second success route/m,
    },
  ];

  for (const c of cases) {
    it(`refuses ${c.name} on create, and on update of an existing workflow`, () => {
      makeProject(seedConfig());
      expectRefused(
        ["create"],
        { name: "review-flow", steps: c.steps ?? ["backend"], conditions: c.conditions },
        c.message
      );

      createReviewFlow();
      expectRefused(
        ["update"],
        { name: "review-flow", steps: c.steps ?? ["backend"], conditions: c.conditions },
        c.message
      );
    });
  }

  it("refuses a label that is not a string before the module runs, for a condition and for a pass route", () => {
    makeProject(seedConfig());
    expectRefused(
      ["create"],
      { name: "review-flow", steps: ["backend"], conditions: [{ from: "backend", to: "reviewer", label: 5 }] },
      /"conditions" must be an array of \{ from, to, label \} strings/
    );
    expectRefused(
      ["create"],
      {
        name: "review-flow",
        steps: ["backend"],
        conditions: [{ from: "reviewer", to: "backend", kind: "success", label: 5 }],
      },
      /"conditions" must be an array of \{ from, to, label \} strings/
    );
  });
});
