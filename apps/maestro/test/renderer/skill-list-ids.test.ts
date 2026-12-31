import { describe, it, expect } from "vitest";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { knownSkillIds, offeredSkillIds } from "../../src/renderer/src/utils/skill-list-ids.js";

// Shaped like discovery.ts output: plugin skills qualified, Maestro's own bare.
const skills = [
  { id: "code-graph:refactor-scout", source: "code-graph" },
  { id: "confidence-check", source: "maestro" },
  { id: "maestro", source: "maestro" },
  { id: "local-skill", source: "project" },
  { id: "my-user-skill", source: "user" },
];

describe("offeredSkillIds", () => {
  const offered = offeredSkillIds(skills);

  it("offers a plugin skill with a single prefix", () => {
    expect(offered).toContain("code-graph:refactor-scout");
    expect(offered).not.toContain("code-graph:code-graph:refactor-scout");
  });

  it("offers a Maestro skill bare", () => {
    expect(offered).toContain("confidence-check");
    expect(offered).not.toContain("maestro:confidence-check");
  });

  it("offers project and user skills bare", () => {
    expect(offered).toContain("local-skill");
    expect(offered).toContain("my-user-skill");
  });

  it("leaves out the orchestrator", () => {
    expect(offered).not.toContain("maestro");
  });
});

describe("knownSkillIds", () => {
  const known = knownSkillIds(skills);

  it("recognises entries stored in either form", () => {
    expect(known.has("code-graph:refactor-scout")).toBe(true);
    expect(known.has("refactor-scout")).toBe(true);
    expect(known.has("confidence-check")).toBe(true);
    expect(known.has("maestro:confidence-check")).toBe(true);
    expect(known.has("local-skill")).toBe(true);
  });

  it("does not know a skill that was never discovered", () => {
    expect(known.has("code-graph:gone")).toBe(false);
  });

  it("flags an entry stored with a doubled plugin prefix as missing", () => {
    expect(known.has("code-graph:code-graph:refactor-scout")).toBe(false);
  });
});

describe("offered ids round-trip through the picker", () => {
  // The picker stores the option value it was given, so every offered id must be recognised as known.
  it("every offered id is known, so a picked skill is never flagged not found", () => {
    const known = knownSkillIds(skills);
    for (const id of offeredSkillIds(skills)) expect(known.has(id)).toBe(true);
  });

  it("a plugin skill and a project skill sharing a bare name are offered as two distinct ids", () => {
    const mixed = [
      { id: "code-graph:scribe", source: "code-graph" },
      { id: "scribe", source: "project" },
    ];
    expect(offeredSkillIds(mixed)).toEqual(["code-graph:scribe", "scribe"]);
  });
});

describe("route wiring", () => {
  // The five start/end lists in components/maestro-settings/skills-section.tsx all read `available` and `known`; the route must not
  // rebuild ids from `source` itself, which is how the doubled prefix and the bare-Maestro mismatch arose.
  const routeSource = fs.readFileSync(
    fileURLToPath(new URL("../../src/renderer/src/components/maestro-settings/skills-section.tsx", import.meta.url)),
    "utf8"
  );

  it("builds the offered and known ids from the shared helper", () => {
    expect(routeSource).toContain("const available = offeredSkillIds(skills);");
    expect(routeSource).toContain("const known = knownSkillIds(skills);");
  });

  it("no longer prefixes the source itself", () => {
    expect(routeSource).not.toContain("skillListId");
    expect(routeSource).not.toMatch(/\$\{s\.source\}:/);
  });
});
