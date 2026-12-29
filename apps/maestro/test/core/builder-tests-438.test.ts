import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

import { PRIOR_SEEDS, SEED_HANDOFFS } from "../../src/core/handoff-seeds.js";
import { ROOT } from "../helpers/git-repo-424";

// Task 438: a builder's handoff to @test lists the tests its change breaks, grouped by reason; the builders' and the
// orchestrator's texts say who owns the tests and that a failure the builder can't explain is its own defect.

const FENCE = "\x60\x60\x60";
const BUILDER_TO_TEST = ["backend/test", "frontend/test", "mobile/test", "infra/test"];
// The field is appended as one line before the closing brace of the json block.
const FIELD_LINE = new RegExp(',\\n {2}"brokenTests": [^\\n]*\\n\\}\\n' + FENCE + "$");

describe("438: the builder -> test seed lists the tests a change breaks", () => {
  it.each(BUILDER_TO_TEST)("%s carries brokenTests grouped by reason, and asks for a count-only reply", (id) => {
    const body = SEED_HANDOFFS[id];
    expect(body).toContain('"brokenTests": [{ "reason": "');
    expect(body).toContain('"tests": ["<test file > test name>"]');
    expect(body).toContain("never a failure you can't explain: that is yours to fix");
  });

  it.each(BUILDER_TO_TEST)("%s: the pre-438 body is the current body without the brokenTests field", (id) => {
    const current = SEED_HANDOFFS[id];
    const prior = PRIOR_SEEDS[id][0];
    expect(prior).not.toContain("brokenTests");
    expect(current).toMatch(FIELD_LINE);
    expect(current.replace(FIELD_LINE, "\n}\n" + FENCE)).toBe(prior);
  });

  it("other seeds do not carry the field", () => {
    expect(SEED_HANDOFFS["backend/reviewer"]).not.toContain("brokenTests");
    expect(SEED_HANDOFFS["test/reviewer"]).not.toContain("brokenTests");
  });
});

describe("438: the builders and the orchestrator say the test agent owns the tests", () => {
  it.each(["backend", "frontend", "mobile", "infra"])("plugins/maestro/agents/%s.md", (name) => {
    const text = fs.readFileSync(path.join(ROOT, "plugins/maestro/agents", name + ".md"), "utf8");
    expect(text).toContain("Add, update or delete tests: @test owns them.");
    expect(text).toContain("List the tests your change breaks in your handoff to @test, grouped by why they fail");
    expect(text).toContain("A failure you can't explain is your own defect to fix, never listed");
    expect(text).toContain("In a workflow with no test step, you fix the tests your change breaks.");
  });

  it("the test agent shows new failing tests fail on the old code", () => {
    const text = fs.readFileSync(path.join(ROOT, "plugins/maestro/agents/test.md"), "utf8");
    expect(text).toContain(
      "When the ticket asks for a failing test first, show that your new tests fail on the old code"
    );
  });

  it("the orchestrator template names the no-test-step case, not the dropped wording", () => {
    const text = fs.readFileSync(path.join(ROOT, "plugins/maestro/templates/maestro/SKILL.md"), "utf8");
    expect(text).toContain("with no test step, a builder's says it fixes the tests it breaks");
    expect(text).not.toContain("fixing a test its change breaks is its job");
  });

  it("no published agent, template or source text still says fixing a broken test is the builder's job", () => {
    const hits: string[] = [];
    const walk = (dir: string): void => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (
          /\.(md|ts|cjs|mjs)$/.test(entry.name) &&
          /its change breaks is its job/.test(fs.readFileSync(full, "utf8"))
        )
          hits.push(path.relative(ROOT, full));
      }
    };
    for (const d of ["plugins/maestro/agents", "plugins/maestro/templates", "apps/maestro/src/core"])
      walk(path.join(ROOT, d));
    expect(hits).toEqual([]);
  });
});
