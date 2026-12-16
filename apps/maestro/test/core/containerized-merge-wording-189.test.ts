// `189`: the wording that tells an agent who runs a containerized worker's merge, and the stale-state rule.
// The orchestrator template is the source of the rendered .claude/skills/maestro/SKILL.md; its STEPS
// region is what refresh delivers (parity.test.ts checks the rendered copy matches). These checks read the
// shipped text itself: a wording test cannot prove the agent obeys it, only that the instruction exists
// where the agent reads it.

import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { findUpPluginRoot } from "../../src/core/install.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;
const TEMPLATE = path.join(PLUGIN_ROOT, "templates", "maestro", "SKILL.md");
const MANAGER = path.join(PLUGIN_ROOT, "skills", "maestro-manager", "SKILL.md");

/** The text between the orchestrator template's STEPS markers, which is the region refresh delivers. */
function stepsRegion(): string {
  const text = fs.readFileSync(TEMPLATE, "utf8");
  const start = text.indexOf("<!-- Maestro:STEPS:START -->");
  const end = text.indexOf("<!-- Maestro:STEPS:END -->");
  expect(start).toBeGreaterThan(-1);
  expect(end).toBeGreaterThan(start);
  return text.slice(start, end);
}

describe("the orchestrator template's containerized-worker wording (189)", () => {
  it("Step 2 (inside STEPS) tells a containerized worker the stale-state rule and to confirm doubtful state", () => {
    const steps = stepsRegion();
    expect(steps).toContain(
      "**Containerized worker (`MAESTRO_WORKER_RUNTIME` is `docker`): don't trust what you read from the main checkout about the host.**"
    );
    expect(steps).toContain("That covers the main checkout's git state");
    expect(steps).toContain("`MAESTRO_WORKER_BASE`");
    expect(steps).toContain("(unset: ask)");
    expect(steps).toContain("confirm it with the manager or the user");
  });

  it("the Step 8 merge says the merge runs on the host, that merge and switch-back refuse in the container, and who runs it", () => {
    const steps = stepsRegion();
    expect(steps).toContain(
      "**Containerized worker (`MAESTRO_WORKER_RUNTIME` is `docker`): the merge runs on the host.**"
    );
    expect(steps).toContain("`merge` and `switch-back` refuse here");
    expect(steps).toContain("the epic manager or the user runs it on the host");
    expect(steps).toContain("Outside an epic, give the user the command.");
  });
});

describe("the manager skill names who merges a containerized worker's task (189)", () => {
  it("has a section that says a containerized worker never merges, and the host merge is by the manager or the user", () => {
    const text = fs.readFileSync(MANAGER, "utf8");
    const at = text.indexOf("## Merging a containerized worker's task");
    expect(at).toBeGreaterThan(-1);
    const section = text.slice(at, text.indexOf("\n## ", at + 5));
    expect(section).toContain("A containerized worker never merges");
    expect(section).toContain("view of the main checkout's git state can be stale");
    expect(section).toContain("**on the host**, by you or the user:");
    // 289: the host merge goes through the printed `excluded merge` line, never the project's own script copy.
    expect(section).toContain("run the `excluded merge` command the report names (it only prints)");
  });

  it("the manager's pointer to that section from its approval rules is present", () => {
    const text = fs.readFileSync(MANAGER, "utf8");
    expect(text).toContain(
      "A containerized worker's\n  merge is approved the same way, but runs on the host (**Merging a containerized worker's task**)."
    );
  });
});
