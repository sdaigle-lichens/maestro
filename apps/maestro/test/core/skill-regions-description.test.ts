// `278` — the orchestrator's frontmatter description is moved forward on install only when it still
// equals a known earlier template description. These are the pure cases of that rule; the installed
// effect (installRuntime, installStatus and the terminal maestro-install.js) is in install.test.ts.

import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  PRIOR_ORCHESTRATOR_DESCRIPTIONS,
  frontmatterDescription,
  syncOrchestratorDescription,
} from "../../src/core/skill-regions.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATE = fs.readFileSync(
  path.join(here, "..", "..", "..", "..", "plugins", "maestro", "templates", "maestro", "SKILL.md"),
  "utf8"
);
const CURRENT = frontmatterDescription(TEMPLATE)!;

/** A frontmatter-led orchestrator skill with the given description value and a body. */
function skill(
  desc: string | null,
  body = "# Maestro\n\n<!-- Maestro:STEPS:START -->\nstep\n<!-- Maestro:STEPS:END -->\n"
): string {
  const descLine = desc === null ? "" : `description: ${desc}\n`;
  return `---\nname: maestro\n${descLine}allowed-tools: Bash(node .claude/scripts/maestro-step1-gates.cjs)\n---\n${body}`;
}

describe("PRIOR_ORCHESTRATOR_DESCRIPTIONS", () => {
  it("lists only quoted earlier values, never the current template description", () => {
    expect(PRIOR_ORCHESTRATOR_DESCRIPTIONS.length).toBeGreaterThanOrEqual(3);
    for (const prior of PRIOR_ORCHESTRATOR_DESCRIPTIONS) {
      expect(prior.startsWith('"') && prior.endsWith('"')).toBe(true);
      expect(prior).not.toBe(CURRENT);
    }
  });

  it("includes the 'start skills' and 'Step 1 gates' descriptions the rule must move", () => {
    expect(PRIOR_ORCHESTRATOR_DESCRIPTIONS.some((d) => d.includes("configured start skills"))).toBe(true);
    expect(PRIOR_ORCHESTRATOR_DESCRIPTIONS.some((d) => d.includes("configured Step 1 gates"))).toBe(true);
  });
});

describe("frontmatterDescription", () => {
  it("returns the raw YAML value, quotes kept, of the leading frontmatter description", () => {
    expect(frontmatterDescription(skill(PRIOR_ORCHESTRATOR_DESCRIPTIONS[0]))).toBe(PRIOR_ORCHESTRATOR_DESCRIPTIONS[0]);
  });

  it("returns null when there is no frontmatter", () => {
    expect(frontmatterDescription('# Maestro\n\ndescription: "in the body"\n')).toBeNull();
  });

  it("returns null when the frontmatter has no description key", () => {
    expect(frontmatterDescription("---\nname: maestro\n---\nbody\n")).toBeNull();
  });

  it("ignores a 'description:' line in the body", () => {
    expect(frontmatterDescription('---\nname: maestro\n---\ndescription: "body line"\n')).toBeNull();
  });

  it("trims trailing spaces and tolerates CRLF line endings", () => {
    expect(frontmatterDescription('---\r\nname: maestro\r\ndescription: "x"   \r\n---\r\nbody\r\n')).toBe('"x"');
  });
});

describe("syncOrchestratorDescription", () => {
  it.each(PRIOR_ORCHESTRATOR_DESCRIPTIONS.map((d, i) => [i, d] as const))(
    "moves prior description #%i to the template's and reports replaced",
    (_i, prior) => {
      const installed = skill(prior);
      const out = syncOrchestratorDescription(installed, TEMPLATE);
      expect(out.replaced).toBe(true);
      expect(frontmatterDescription(out.text)).toBe(CURRENT);
    }
  );

  it("keeps the rest of the file byte for byte: other frontmatter and the whole body", () => {
    const body = '# Maestro\n\ndescription: "a body line that must survive"\n\n## My section\n';
    const installed = skill(PRIOR_ORCHESTRATOR_DESCRIPTIONS[1], body);
    const out = syncOrchestratorDescription(installed, TEMPLATE);
    expect(out.text).toBe(skill(CURRENT, body));
  });

  it("does not touch a 'description:' line in the body when the frontmatter has none", () => {
    const installed = "---\nname: maestro\n---\n# Maestro\ndescription: " + PRIOR_ORCHESTRATOR_DESCRIPTIONS[0] + "\n";
    const out = syncOrchestratorDescription(installed, TEMPLATE);
    expect(out).toEqual({ text: installed, replaced: false });
  });

  it("does not touch a 'description:' line in the body after a prior frontmatter description", () => {
    const body = "# Maestro\ndescription: " + PRIOR_ORCHESTRATOR_DESCRIPTIONS[0] + "\n";
    const out = syncOrchestratorDescription(skill(PRIOR_ORCHESTRATOR_DESCRIPTIONS[0], body), TEMPLATE);
    expect(out.text.endsWith(body)).toBe(true);
    const fmLines = out.text
      .slice(0, out.text.indexOf("\n---\n", 4))
      .split("\n")
      .filter((l) => l.startsWith("description:"));
    expect(fmLines).toEqual([`description: ${CURRENT}`]);
  });

  it("keeps a hand-edited description verbatim and reports not replaced", () => {
    const installed = skill('"Written by a human for this project."');
    expect(syncOrchestratorDescription(installed, TEMPLATE)).toEqual({ text: installed, replaced: false });
  });

  it("leaves an already-current description alone and reports not replaced", () => {
    const installed = skill(CURRENT);
    expect(syncOrchestratorDescription(installed, TEMPLATE)).toEqual({ text: installed, replaced: false });
  });

  it("is a no-op on an installed file with no frontmatter", () => {
    const installed = "# Old orchestrator\n\nno frontmatter here\n";
    expect(syncOrchestratorDescription(installed, TEMPLATE)).toEqual({ text: installed, replaced: false });
  });

  it("is a no-op when the installed file has frontmatter but no description key", () => {
    const installed = skill(null);
    expect(syncOrchestratorDescription(installed, TEMPLATE)).toEqual({ text: installed, replaced: false });
  });

  it("is a no-op when the template has no frontmatter description", () => {
    const installed = skill(PRIOR_ORCHESTRATOR_DESCRIPTIONS[0]);
    expect(syncOrchestratorDescription(installed, "# no frontmatter\n")).toEqual({ text: installed, replaced: false });
  });

  it("is idempotent: a second run changes nothing and reports not replaced", () => {
    const once = syncOrchestratorDescription(skill(PRIOR_ORCHESTRATOR_DESCRIPTIONS[2]), TEMPLATE);
    const twice = syncOrchestratorDescription(once.text, TEMPLATE);
    expect(once.replaced).toBe(true);
    expect(twice).toEqual({ text: once.text, replaced: false });
  });

  it("keeps CRLF line endings on the frontmatter and body it rewrites", () => {
    const lf = skill(PRIOR_ORCHESTRATOR_DESCRIPTIONS[0]);
    const crlf = lf.replace(/\n/g, "\r\n");
    const out = syncOrchestratorDescription(crlf, TEMPLATE);
    expect(out.replaced).toBe(true);
    expect(out.text).toBe(skill(CURRENT).replace(/\n/g, "\r\n"));
    expect(out.text.match(/(?<!\r)\n/)).toBeNull();
  });
});
