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

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;
const TEMPLATE = path.join(PLUGIN_ROOT, "templates", "maestro", "SKILL.md");
const MANAGER = path.join(PLUGIN_ROOT, "skills", "maestro-manager", "SKILL.md");
const LAND = path.join(PLUGIN_ROOT, "skills", "land-the-task", "SKILL.md");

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

// `372`: the refresh hand-off wording. The full containerized refresh paragraph lives once, in land-the-task step 5;
// the template keeps one pointer line; the manager describes one combined request for workers waiting together.
// Wording tests only: they show the instruction exists where the agent reads it, not that the agent obeys it.
describe("the containerized refresh instruction is written in full only in land-the-task step 5 (372)", () => {
  const FULL_LEAD = "In a containerized worker never run `pnpm refresh:runtime`";

  it("land-the-task step 5 keeps the exact --dir command, 'never plain', 'on the host', and the parity plus affected-tests re-run", () => {
    const text = fs.readFileSync(LAND, "utf8");
    const at = text.indexOf(FULL_LEAD);
    expect(at).toBeGreaterThan(-1);
    const step5 = text.indexOf("## 5. Rebuild generated files");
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
    expect(para).toContain("before the commit request");
  });

  it("the full paragraph is written once in the shipped plugin: no other file repeats it", () => {
    const hits = shippedMarkdown().filter((f) => fs.readFileSync(f, "utf8").includes(FULL_LEAD));
    expect(hits).toEqual([LAND]);
    const plain = shippedMarkdown().filter((f) =>
      fs.readFileSync(f, "utf8").includes("would refresh the main checkout")
    );
    expect(plain).toEqual([LAND]);
  });

  it("the template keeps exactly one refresh:runtime line, pointing at land-the-task step 5", () => {
    const text = fs.readFileSync(TEMPLATE, "utf8");
    const lines = text.split("\n").filter((l) => l.includes("refresh:runtime"));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain("never run `pnpm refresh:runtime` in the container");
    expect(lines[0]).toContain("land-the-task step 5 says how");
    expect(text).not.toContain("pnpm --dir");
  });
});

describe("the manager describes one combined refresh request for workers waiting together (372)", () => {
  it("asks the user once, one '!' line joined with && in merge-plan order, never naming the main checkout", () => {
    const text = fs.readFileSync(MANAGER, "utf8").replace(/\s+/g, " ");
    expect(text).toContain(
      "Several workers' refresh requests (pre-commit or merge-turn) waiting at once: ask the user once"
    );
    expect(text).toContain(
      "one `!` line joining each worktree's own `pnpm --dir <worktree> refresh:runtime` with `&&` in merge-plan order, never naming the main checkout."
    );
  });

  it("holds no worker for its siblings, and each worker still gets its own reply and re-runs its parity tests", () => {
    const text = fs.readFileSync(MANAGER, "utf8");
    expect(text).toContain("Hold no worker for its siblings; each still gets its own reply");
    expect(text).toContain("and re-runs its parity tests.");
  });

  it("the manager SKILL.md word count does not go up from the base (wc -w of 8bd30a42)", () => {
    const now = fs.readFileSync(MANAGER, "utf8");
    const base = execFileSync("git", ["show", "8bd30a42:plugins/maestro/skills/maestro-manager/SKILL.md"], {
      cwd: PLUGIN_ROOT,
      encoding: "utf8",
    });
    const words = (s: string) => s.split(/\s+/).filter(Boolean).length;
    expect(words(now)).toBeLessThanOrEqual(words(base));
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
