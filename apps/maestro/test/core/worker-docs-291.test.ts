// `291`: the published worker-runtime pages link to each other by heading anchor (the host-worker
// "not isolated" section in sandbox.md is linked from herdr.md and the manager skill). A heading edit
// that moves an anchor breaks the link silently, so every relative `file.md#anchor` link in those
// pages must name a heading that exists in its target. Pure file reads, no process spawned.

import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { findUpPluginRoot } from "../../src/core/install.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN = findUpPluginRoot(here)!;
const PAGES = [
  path.join(PLUGIN, "skills", "maestro-install", "references", "sandbox.md"),
  path.join(PLUGIN, "skills", "maestro-install", "references", "herdr.md"),
  path.join(PLUGIN, "skills", "maestro-manager", "SKILL.md"),
];

/** GitHub's heading anchor: lowercase, drop punctuation and backticks, spaces become hyphens. */
function slug(heading: string): string {
  return heading
    .toLowerCase()
    .replace(/`/g, "")
    .replace(/[^\p{L}\p{N}\s_-]/gu, "")
    .trim()
    .replace(/\s/g, "-");
}

/** The anchors of a page's headings, skipping fenced code blocks (their `#` lines are not headings). */
function anchorsOf(file: string): Set<string> {
  const anchors = new Set<string>();
  let fenced = false;
  for (const line of fs.readFileSync(file, "utf8").split("\n")) {
    if (line.trimStart().startsWith("```")) fenced = !fenced;
    const m = !fenced && /^#{1,6} (.+)$/.exec(line);
    if (m) anchors.add(slug(m[1]));
  }
  return anchors;
}

describe("published worker-runtime pages (291)", () => {
  it("every relative file.md#anchor link names a heading in its target", () => {
    const links: { from: string; target: string; anchor: string }[] = [];
    for (const page of PAGES) {
      for (const m of fs.readFileSync(page, "utf8").matchAll(/\]\(([^)\s#]+\.md)#([^)\s]+)\)/g)) {
        links.push({ from: page, target: path.resolve(path.dirname(page), m[1]), anchor: m[2] });
      }
    }
    // The check must bite: the pages do link across each other.
    expect(links.length).toBeGreaterThan(0);
    const broken = links.filter((l) => !fs.existsSync(l.target) || !anchorsOf(l.target).has(l.anchor));
    expect(broken.map((l) => `${path.relative(PLUGIN, l.from)} -> ${path.basename(l.target)}#${l.anchor}`)).toEqual([]);
  });

  it("the host-worker section that herdr.md and the manager skill link to exists", () => {
    expect(anchorsOf(PAGES[0]).has("a-host-worker-is-not-isolated-from-the-main-checkout")).toBe(true);
  });
});
