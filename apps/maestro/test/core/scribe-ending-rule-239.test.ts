// `239` (folded in from `254`): the scribe's ending rule is the same three-way rule in the report seed's
// ending note and in both copies of the shipped scribe agent. Pins the "once per task" wording of the
// scribe -> test body and keeps every previous body as a prior seed.

import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { SCRIBE_TEST_FOLLOWUP_LABEL } from "../../src/core/scribe-test-label.js";
import { SCRIBE_BUILDER_PARTIAL_LABEL } from "../../src/core/builder-followup-routes.js";
import { seededReportDefault, priorReportSeeds } from "../../src/core/report-defaults.js";
import { SEED_HANDOFFS, PRIOR_SEEDS } from "../../src/core/handoff-seeds.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(here, "../../../..");
const PLUGIN_SCRIBE = path.join(ROOT, "plugins/maestro/agents/scribe.md");
const MIRROR_SCRIBE = path.join(ROOT, ".claude/agents/scribe.md");

const section = (text: string): string => {
  const start = text.indexOf("Which label:");
  const end = text.indexOf("## Boundaries", start);
  return text.slice(start, end === -1 ? undefined : end);
};

const SCRIBE_TEST_LABEL = `HANDOFF: ${SCRIBE_TEST_FOLLOWUP_LABEL}`;
const BUILDER_LABEL = `HANDOFF: ${SCRIBE_BUILDER_PARTIAL_LABEL}`;
// The 239 wording of the rule's first sentence in the seeded note (the "every remaining edit" branch).
const TEST_ONLY_RULE = "Every remaining edit is in a test file";
const OTHER_FILE_RULE = "Any other file must change too";
const NO_ROUTE_RULE = "Your injected routes have no such label";

describe("239: the report seed's ending note carries the three-way rule", () => {
  const note = seededReportDefault("scribe") ?? "";

  it("names the scribe -> test label for test-only edits, the scribe -> builder label when another file must change, and bare partial only without the route", () => {
    expect(note).toContain(TEST_ONLY_RULE);
    expect(note).toContain(`\`HANDOFF: ${SCRIBE_TEST_FOLLOWUP_LABEL}\``);
    expect(note).toContain(OTHER_FILE_RULE);
    expect(note).toContain(`\`HANDOFF: ${SCRIBE_BUILDER_PARTIAL_LABEL}\``);
    expect(note).toContain(NO_ROUTE_RULE);
    expect(note).toContain("`HANDOFF: partial`");
  });

  it("says each of the first two labels is used at most once per task", () => {
    expect(note).toContain("at most once per task");
    expect(note).not.toContain("at most once per run");
  });

  // `425`: two newer bodies replaced it, so the pre-239 ending fell off the two kept priors (`340`).
  it("the kept prior seeds carry the three-way rule too, and none is the current body", () => {
    const priors = priorReportSeeds("scribe");
    expect(priors.length).toBe(2);
    for (const p of priors) expect(p).toContain(NO_ROUTE_RULE);
    expect(priors.some((p) => p.includes("When you could not finish, end with a condition label"))).toBe(false);
    expect(priors).not.toContain(note);
  });
});

describe("239: both shipped scribe agent files give the same rule", () => {
  const plugin = fs.readFileSync(PLUGIN_SCRIBE, "utf8");
  const mirror = fs.readFileSync(MIRROR_SCRIBE, "utf8");

  it("the 'Which label' sections of the plugin and this repo's mirror are identical", () => {
    expect(section(plugin)).not.toBe("");
    expect(section(mirror)).toBe(section(plugin));
  });

  it("both files state the three branches and the labels they use", () => {
    for (const text of [plugin, mirror]) {
      const s = section(text);
      expect(s).toContain(TEST_ONLY_RULE);
      expect(s).toContain(OTHER_FILE_RULE);
      expect(s).toContain(NO_ROUTE_RULE);
      expect(s).toContain(SCRIBE_TEST_LABEL);
      expect(s).toContain(BUILDER_LABEL);
      expect(s).toContain("`HANDOFF: partial`");
      expect(s).toContain("at most once per task");
    }
  });

  it("the report seed's rule and the shipped agent's rule name the same labels", () => {
    const note = seededReportDefault("scribe") ?? "";
    for (const label of [SCRIBE_TEST_FOLLOWUP_LABEL, SCRIBE_BUILDER_PARTIAL_LABEL]) {
      expect(note).toContain(label);
      expect(section(plugin)).toContain(label);
    }
  });
});

describe("239: the scribe -> test handoff details say once per task, with the previous body kept", () => {
  it("the current body says 'at most once per task'", () => {
    expect(SEED_HANDOFFS["scribe/test"]).toContain("at most once per task");
    expect(SEED_HANDOFFS["scribe/test"]).not.toContain("once per run");
  });

  it("the previous body (once per run) is a prior seed, so an existing store upgrades", () => {
    const priors = PRIOR_SEEDS["scribe/test"] ?? [];
    const old = priors.find((p) => p.includes("at most once per run"));
    expect(old).toBeDefined();
    expect(old).toContain('"first_request_this_run"');
    expect(priors).not.toContain(SEED_HANDOFFS["scribe/test"]);
  });
});
