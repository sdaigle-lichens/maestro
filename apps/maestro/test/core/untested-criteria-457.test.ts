// `457` part 5: which reasons count for an untested acceptance criterion. The published test agent, the project's own
// copy, the published reviewer's coverage check and the test to reviewer payload state one rule. Reads the real files.
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { findUpPluginRoot } from "../../src/core/install.js";
import { PRIOR_SEEDS, SEED_HANDOFFS } from "../../src/core/handoff-seeds.js";

const PLUGIN_ROOT = findUpPluginRoot(path.dirname(fileURLToPath(import.meta.url)))!;
const REPO = path.resolve(PLUGIN_ROOT, "..", "..");
const read = (...p: string[]) => fs.readFileSync(path.join(...p), "utf8");
/** One line, with either quote style read the same: the payload shape is JSON, so it quotes with an apostrophe. */
const flat = (text: string) => text.replace(/\s+/g, " ").replaceAll('"', "'").toLowerCase();

const section = (text: string) => /### Every acceptance criterion\n[\s\S]*?(?=\n#{2,3} )/.exec(text)?.[0] ?? "";
const publishedTest = section(read(PLUGIN_ROOT, "agents", "test.md"));
const projectTest = section(read(REPO, ".claude", "agents", "test.md"));
const coverageCheck =
  /^.*\*\*Coverage independence\*\*.*$/m.exec(read(PLUGIN_ROOT, "agents", "reviewer.md"))?.[0] ?? "";
const payloadLine = (text: string) => /^.*"acceptance_coverage".*$/m.exec(text)?.[0] ?? "";
const seed = payloadLine(SEED_HANDOFFS["test/reviewer"]!);

describe("one rule for an untested acceptance criterion (457)", () => {
  it.each([
    ["the published test agent", publishedTest],
    ["the project's test agent", projectTest],
    ["the published reviewer's coverage check", coverageCheck],
    ["the test to reviewer payload", seed],
  ])("%s: the reason that counts, the three that do not, and a missing target", (_who, raw) => {
    const text = flat(raw);
    expect(text).toContain("what makes a test impossible here, e.g. it needs a live host");
    for (const excuse of ["'not done yet'", "'out of time'", "'covered by the builder'"])
      expect(text).toContain(excuse);
    expect(text).toContain("are no reasons");
    expect(text).toMatch(/a test that passes because its target is missing or not installed counts as no test/);
  });

  it("the test agent ends with SUCCESS only when each criterion has a test or a reason, and needs no extra full run", () => {
    expect(flat(publishedTest)).toContain(
      "before you end with success, every acceptance criterion has a test or a stated"
    );
    expect(flat(publishedTest)).toContain("each new test reaches the code it is about");
    expect(flat(publishedTest)).toContain("this asks for no extra full run");
    expect(projectTest).toBe(publishedTest);
  });

  it("the reviewer fails a criterion with neither", () => {
    expect(coverageCheck).toContain("FAIL back to the test agent");
    expect(coverageCheck).toContain("has neither a test nor a reason");
  });

  it("the project's handoff file carries the seed's line, and the replaced seed is known as an earlier one", () => {
    expect(payloadLine(read(REPO, ".claude", "handoffs", "test", "reviewer.md"))).toBe(seed);
    const earlier = PRIOR_SEEDS["test/reviewer"]!;
    expect(earlier).not.toContain(SEED_HANDOFFS["test/reviewer"]);
    expect(earlier.some((s) => s.includes(`=> <test names, or 'untested: <reason>'>`))).toBe(true);
  });
});
