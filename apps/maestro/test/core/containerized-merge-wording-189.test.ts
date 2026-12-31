// `189`: the wording that tells an agent who runs a containerized worker's merge, and the stale-state rule.
// The orchestrator template is the source of the rendered .claude/skills/maestro/SKILL.md; its STEPS
// region is what refresh delivers (parity.test.ts checks the rendered copy matches). These checks read the
// shipped text itself: a wording test cannot prove the agent obeys it, only that the instruction exists
// where the agent reads it.

import { describe, it, expect } from "vitest";
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { findUpPluginRoot } from "../../src/core/install.js";
import { stopText } from "../helpers/stop-text.js";
import { renderRuntime } from "../../src/core/runtime-instructions.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;
const TEMPLATE = path.join(PLUGIN_ROOT, "templates", "maestro", "SKILL.md");
// The words cap base is defined once, in maestro-manager-size-bases.json (beside this file).
const WORDS_BASE: string = JSON.parse(
  fs.readFileSync(path.join(here, "maestro-manager-size-bases.json"), "utf8")
).words;
const MANAGER = path.join(PLUGIN_ROOT, "skills", "maestro-manager", "SKILL.md");
const LAND = path.join(PLUGIN_ROOT, "skills", "land-the-task", "SKILL.md");
// 374: the containerized landing passages (step 5's host refresh included) moved to this reference.
const LAND_CONTAINER = path.join(PLUGIN_ROOT, "skills", "land-the-task", "references", "containerized-worker.md");
const MANAGER_CONTAINER = path.join(PLUGIN_ROOT, "skills", "maestro-manager", "references", "containerized-worker.md");
// 412: the merge procedure moved out of the core into its own reference.
const MANAGER_MERGING = path.join(PLUGIN_ROOT, "skills", "maestro-manager", "references", "merging.md");

/** Every shipped markdown file under plugins/maestro, for the "appears in full only once" checks. */
function shippedMarkdown(dir = PLUGIN_ROOT): string[] {
  const out: string[] = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...shippedMarkdown(p));
    else if (e.name.endsWith(".md")) out.push(p);
  }
  return out;
}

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
  // 374: Step 2's containerized rules print from `maestro-task-status.cjs runtime worker`, which STEPS runs.
  it("Step 2 (inside STEPS) tells a containerized worker the stale-state rule and to confirm doubtful state", () => {
    expect(stepsRegion()).toContain("node .claude/scripts/maestro-task-status.cjs runtime worker");
    const steps = renderRuntime("worker", true);
    expect(steps).toContain("Containerized worker (`MAESTRO_WORKER_RUNTIME` is `docker`)");
    expect(steps).toContain("**Don't trust what you read from the main checkout about the host.**");
    expect(steps).toContain("That covers the main checkout's git state");
    expect(steps).toContain("`MAESTRO_WORKER_BASE`");
    expect(steps).toContain("(unset: ask)");
    expect(steps).toContain("confirm it with the manager or the user");
  });

  it("the Step 8 merge says the merge runs on the host, that merge and switch-back refuse in the container, and who runs it", () => {
    expect(stepsRegion()).toContain("node .claude/scripts/maestro-task-status.cjs runtime merge");
    const steps = renderRuntime("merge", true);
    expect(steps).toContain(
      "**Containerized worker (`MAESTRO_WORKER_RUNTIME` is `docker`): the merge runs on the host.**"
    );
    expect(steps).toContain("`merge` and `switch-back` refuse here");
    // 452: one procedure: the merge turn first, then a Merge request the manager's docker-merge step runs.
    expect(steps).toContain("do your merge turn first");
    expect(steps).toContain("The manager runs the docker-merge step that `merge-plan` prints");
    expect(steps).toContain("A task outside an epic: link it to an epic first, as the refusal prints");
  });
});

describe("the manager skill names who merges a containerized worker's task (189)", () => {
  it("has a section that says a containerized worker never merges, and the host merge is by the manager or the user", () => {
    // 374: the containerized half of the merge moved to the manager's containerized-worker reference.
    const text = fs.readFileSync(MANAGER_CONTAINER, "utf8");
    const at = text.indexOf("## Merging its task");
    expect(at).toBeGreaterThan(-1);
    const section = text.slice(at, text.indexOf("\n## ", at + 5));
    expect(section).toContain("A containerized worker never merges");
    expect(section).toContain("view of the main checkout's git state can be stale");
    // 452: one procedure on both sides: the worker's merge turn, then the docker-merge step merge-plan prints.
    expect(section).toContain("**on the host**, by you: the `docker-merge` step `merge-plan` prints");
    expect(section.replace(/\s+/g, " ")).toContain("in an epic the worker does its merge turn first");
    expect(section).not.toContain("excluded merge");
  });

  it("the manager's pointer to that section from its approval rules is present", () => {
    // 412: the approval rule stays in the core; the "read it before" list lives in the containerized reference.
    expect(fs.readFileSync(MANAGER, "utf8").replace(/\s+/g, " ")).toContain(
      "A Docker worker's merge is approved the same way, but runs on the host (containerized-worker.md)."
    );
    const text = fs.readFileSync(MANAGER_CONTAINER, "utf8").replace(/\s+/g, " ");
    expect(text).toContain(
      "before you reply to it or tell it anything, resume it, give it its merge turn, merge its task"
    );
  });
});

// `372`: the refresh hand-off wording. The full containerized refresh paragraph lives once, in land-the-task step 5;
// the template keeps one pointer line; the manager describes one combined request for workers waiting together.
// Wording tests only: they show the instruction exists where the agent reads it, not that the agent obeys it.
describe("the containerized refresh instruction is written in full only in land-the-task step 5 (372)", () => {
  const FULL_LEAD = "In a containerized worker never run `pnpm refresh:runtime`";

  it("land-the-task step 5 keeps the exact --dir command, 'never plain', 'on the host', and the parity plus affected-tests re-run", () => {
    // 374: step 5 points to the containerized reference, whose step 5 section holds the paragraph.
    expect(fs.readFileSync(LAND, "utf8")).toContain(
      "[references/containerized-worker.md](references/containerized-worker.md) says how the host runs it"
    );
    const text = fs.readFileSync(LAND_CONTAINER, "utf8");
    const at = text.indexOf(FULL_LEAD);
    expect(at).toBeGreaterThan(-1);
    const step5 = text.indexOf("## Step 5: `pnpm refresh:runtime` runs on the host");
    const step6 = text.indexOf("\n## ", step5 + 5);
    expect(step5).toBeGreaterThan(-1);
    expect(at).toBeGreaterThan(step5);
    expect(at).toBeLessThan(step6);
    const para = text.slice(at, text.indexOf("\n\n", at)).replace(/\s+/g, " ");
    expect(para).toContain("`pnpm --dir <WT> refresh:runtime`");
    expect(para).toContain("on the host with `!`");
    expect(para).toContain("never plain `pnpm refresh:runtime`");
    expect(para).toContain("Wait for the reply that it ran");
    expect(para).toContain("re-run the parity test and the affected tests (not the full verification)");
    // 452: the refresh comes before the review, and the text names who to ask in each case.
    expect(para).toContain("before the review");
    expect(para).toContain("with no epic or no reachable manager, ask the user");
  });

  it("the full paragraph is written once in the shipped plugin: no other file repeats it", () => {
    const hits = shippedMarkdown().filter((f) => fs.readFileSync(f, "utf8").includes(FULL_LEAD));
    expect(hits).toEqual([LAND_CONTAINER]);
    const plain = shippedMarkdown().filter((f) =>
      fs.readFileSync(f, "utf8").includes("would refresh the main checkout")
    );
    expect(plain).toEqual([LAND_CONTAINER]);
  });

  it("the template keeps exactly one refresh:runtime line, pointing at land-the-task step 5", () => {
    // 374: the line moved from the template's principles to the containerized worker's runtime text.
    expect(fs.readFileSync(TEMPLATE, "utf8")).not.toContain("refresh:runtime");
    const text = renderRuntime("worker", true);
    const lines = text.split("\n").filter((l) => l.includes("refresh:runtime"));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain("never run `pnpm refresh:runtime` in the container");
    expect(lines[0]).toContain("land-the-task step 5 says how");
    expect(text).not.toContain("pnpm --dir");
  });
});

describe("the manager describes one combined refresh request for workers waiting together (372)", () => {
  it("asks the user once, one '!' line joined with && in merge-plan order, never naming the main checkout", () => {
    const text = fs.readFileSync(MANAGER_MERGING, "utf8").replace(/\s+/g, " ");
    expect(text).toContain(
      "Several workers' refresh requests (pre-review or merge-turn) waiting at once: ask the user once"
    );
    expect(text).toContain(
      "one `!` line joining each worktree's own `pnpm --dir <worktree> refresh:runtime` with `&&` in merge-plan order, never naming the main checkout."
    );
  });

  it("holds no worker for its siblings, and each worker still gets its own reply and re-runs its parity tests", () => {
    const text = fs.readFileSync(MANAGER_MERGING, "utf8");
    expect(text).toContain("Hold no worker for its siblings; each still gets its own reply");
    expect(text).toContain("and re-runs its parity tests.");
  });

  it("the manager SKILL.md word count does not go up from the base (wc -w of 8bd30a42)", () => {
    const now = fs.readFileSync(MANAGER, "utf8");
    const base = execFileSync("git", ["show", `${WORDS_BASE}:plugins/maestro/skills/maestro-manager/SKILL.md`], {
      cwd: PLUGIN_ROOT,
      encoding: "utf8",
    });
    const words = (s: string) => s.split(/\s+/).filter(Boolean).length;
    expect(
      words(now),
      `maestro-manager SKILL.md word cap: ${words(base)} (base ${WORDS_BASE}); now ${words(now)}; ` +
        `headroom ${words(base) - words(now)}. See .claude/rules/maestro-manager-size-caps.md`
    ).toBeLessThanOrEqual(words(base));
  });
});

describe("the template recommends about 2 KB for briefs and enforces nothing (372)", () => {
  it("the direction brief and the human-review brief both say around 2 KB, a recommendation, detail in the task file", () => {
    // 373: both briefs' wording moved to the manager-review and human-review stop outputs.
    expect(fs.readFileSync(TEMPLATE, "utf8")).not.toContain("around 2 KB");
    const text = `${stopText("manager-review")}\n${stopText("human-review")}`;
    const hits = text.split("\n").filter((l) => l.includes("around 2 KB"));
    expect(hits).toHaveLength(2);
    for (const l of hits) {
      expect(l).toContain("a recommendation, not enforced");
      expect(l).toContain("detail left in the task file");
    }
  });
});
