// `420`: the landing skill's core is at most 12,000 characters (the size the task sets, so a landing's first read stays
// small: 418's landing reached 131,000 tokens at the merge question), every rule that left the core lives in a named
// reference the core links, and the core keeps the sections 0 to 9 the pull-request landing skill follows by reference.
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { findUpPluginRoot } from "../../src/core/install.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const SKILL_DIR = path.join(findUpPluginRoot(here)!, "skills", "land-the-task");
const core = fs.readFileSync(path.join(SKILL_DIR, "SKILL.md"), "utf8");

describe("land-the-task core (420)", () => {
  it("is at most 12,000 characters (about 11,914 at task 420), so the first read stays short", () => {
    expect(core.length).toBeLessThanOrEqual(12000);
  });

  it("keeps sections 0 to 9 in order, by number, for the pull-request landing skill to follow", () => {
    const nums = [...core.matchAll(/^## (\d)\. /gm)].map((m) => Number(m[1]));
    expect(nums).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  it("links every reference it names, and each named reference exists", () => {
    const links = [...core.matchAll(/\(references\/([\w-]+\.md)\)/g)].map((m) => m[1]);
    expect(links.length).toBeGreaterThan(0);
    for (const name of new Set(links)) expect(fs.existsSync(path.join(SKILL_DIR, "references", name))).toBe(true);
  });

  it("gives the one-line form for a blocked git, with the message from a file and the pinned rebase joined by &&", () => {
    expect(core).toContain("! git -C <WT> add -- <file>...");
    expect(core).toContain("git -C <WT> commit -F <message file>");
    expect(core).toContain("&& <rebase>");
    expect(core).toContain("running it is the approval");
  });

  it("points the sandbox-skipped line to its reference, read only when the branch changes a listed path", () => {
    expect(core).toContain("references/sandbox-skipped-tests.md");
    const ref = fs.readFileSync(path.join(SKILL_DIR, "references", "sandbox-skipped-tests.md"), "utf8");
    expect(ref).toContain("to run with `!`");
    expect(ref).toContain("before the merge question");
  });

  it("the pull-request landing skill still follows sections 0 to 7 of this core by reference", () => {
    const pr = fs.readFileSync(
      path.join(findUpPluginRoot(here)!, "skills", "land-the-task-with-pr", "SKILL.md"),
      "utf8"
    );
    expect(pr).toContain("sections **0 to 7**");
    expect(pr).toContain("land-the-task/SKILL.md");
  });
});
