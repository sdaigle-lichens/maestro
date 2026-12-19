// `333`: every relative link in the landing skill bodies resolves to a file that ships with the plugin, and the
// worktree-teardown reference the land-the-task body points to exists. In-process: reads the files, runs nothing.

import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { findUpPluginRoot } from "../../src/core/install.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;
const SKILLS = path.join(PLUGIN_ROOT, "skills");
const LANDING = ["land-the-task", "land-the-task-with-pr"];

function relativeLinks(markdown: string): string[] {
  const links: string[] = [];
  for (const m of markdown.matchAll(/\]\(([^)\s]+)\)/g)) {
    const target = m[1].split("#")[0];
    if (target && !/^[a-z]+:/i.test(target)) links.push(target);
  }
  return links;
}

describe("landing skill references (333)", () => {
  for (const name of LANDING) {
    it(`${name}: every relative link resolves to a shipped file`, () => {
      const dir = path.join(SKILLS, name);
      const body = fs.readFileSync(path.join(dir, "SKILL.md"), "utf8");
      const links = relativeLinks(body);
      for (const link of links) {
        expect(fs.existsSync(path.resolve(dir, link)), link).toBe(true);
      }
    });
  }

  it("land-the-task links the worktree-teardown reference, which names the setting", () => {
    const body = fs.readFileSync(path.join(SKILLS, "land-the-task", "SKILL.md"), "utf8");
    expect(body).toContain("references/worktree-teardown.md");
    const ref = fs.readFileSync(path.join(SKILLS, "land-the-task", "references", "worktree-teardown.md"), "utf8");
    expect(ref).toContain("landing.worktree_teardown");
  });
});

// The post-mortem skill's step 5 moved to references/explore-fixes.md: the pointer must carry the exact
// read condition (user-run retro only), and the reference must exist where the pointer resolves.
describe("post-mortem skill reference (step 5 pointer)", () => {
  const PM = path.join(SKILLS, "maestro-post-mortem");

  it("every relative link in the post-mortem SKILL.md resolves to a shipped file", () => {
    const body = fs.readFileSync(path.join(PM, "SKILL.md"), "utf8");
    const links = relativeLinks(body);
    expect(links).toContain("references/explore-fixes.md");
    for (const link of links) {
      expect(fs.existsSync(path.resolve(PM, link)), link).toBe(true);
    }
  });

  it("step 5 reads the reference only when the user asked for /maestro-post-mortem", () => {
    const body = fs.readFileSync(path.join(PM, "SKILL.md"), "utf8");
    expect(body).toMatch(/When the user asked for `\/maestro-post-mortem`, read \[`references\/explore-fixes\.md`\]/);
    expect(body).toContain("Never read it in an epic worker's orchestrator Step 5");
  });
});
