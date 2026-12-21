// `389`: the rows the reviewer reads from the test -> reviewer seed, the tracked rendered copy, the
// project's test agent text and the SubagentStart bundle. Real files, no mocks.

import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { SEED_HANDOFFS } from "../../src/core/handoff-seeds.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "../../../..");
const ID = "test/reviewer";

describe("389: the seed body is valid and names no tool or verdict", () => {
  it("its json fence parses once the <placeholders> are quoted strings", () => {
    const body = SEED_HANDOFFS[ID];
    const fence = /```json\n([\s\S]*?)\n```/.exec(body);
    expect(fence).not.toBeNull();
    const parsed = JSON.parse(fence![1]) as Record<string, unknown>;
    expect(parsed).toHaveProperty("builder_consumers");
    expect(parsed).toHaveProperty("builder_behaviors");
  });

  it("names no tool (the 164 rule) and no reviewer verdict wording", () => {
    const body = SEED_HANDOFFS[ID];
    expect(body).not.toMatch(/\b(Agent|Bash|Read|Edit|Write|Grep|Glob|Skill|SendMessage|TaskStop)\b/);
    expect(body).not.toMatch(/\b(FAIL|PASS|verdict)\b/);
  });
});

describe("389: the tracked rendered copy and the SubagentStart bundle carry the new body", () => {
  it("the tracked .claude/handoffs/test/reviewer.md equals the new seed byte for byte", () => {
    const rendered = fs.readFileSync(path.join(repo, ".claude/handoffs/test/reviewer.md"), "utf8");
    expect(rendered).toBe(SEED_HANDOFFS[ID]);
  });

  it("the plugin's SubagentStart bundle embeds the new body for a project with no rendered copy", () => {
    const bundle = fs.readFileSync(path.join(repo, "plugins/maestro/scripts/lib/maestro-session.cjs"), "utf8");
    expect(bundle).toContain("every entry needs one, or 'untested: <reason>'");
    expect(bundle).toContain("builder_behaviors");
  });
});

describe("389: this repository's test agent carries the consumers rule", () => {
  const agent = () => fs.readFileSync(path.join(repo, ".claude/agents/test.md"), "utf8");

  it("says every consumers row and listed behaviour needs a test before the hand-off", () => {
    const text = agent();
    expect(text).toContain("### The builder's consumers and behaviours");
    expect(text).toMatch(
      /every row of the builder's `consumers` table and every entry of its `behaviors` needs a test/
    );
    expect(text).toContain("Map each one in `builder_consumers` and `builder_behaviors`");
  });

  it("says an untested row is a reviewer FAIL to test unless the reviewer runs the branch itself", () => {
    const text = agent();
    expect(text).toContain("`untested: <reason>`");
    expect(text).toMatch(/FAIL to test unless the reviewer runs that branch itself/);
    expect(text).toContain("maestro-review-checklist");
  });

  it("the review checklist still states the same rule the agent text paraphrases", () => {
    const checklist = fs.readFileSync(path.join(repo, ".claude/skills/maestro-review-checklist/SKILL.md"), "utf8");
    expect(checklist).toMatch(/untested/i);
    expect(checklist).toMatch(/FAIL/);
  });
});
