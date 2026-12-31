// `245`: the /maestro page edits `open_closed_managers` and its always-list. No jsdom here, so
// the wiring is pinned at source level, like the other renderer tests.

import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const ROUTE = readFileSync(
  fileURLToPath(new URL("../../src/renderer/src/components/maestro-settings/managers-section.tsx", import.meta.url)),
  "utf8"
);
const flat = (text: string) => text.replace(/\s+/g, " ");

describe("the closed managers settings on /maestro (245)", () => {
  it("reads and saves through the open-closed-managers IPC only", () => {
    expect(ROUTE).toContain("window.maestro.data.openClosedManagers()");
    expect(ROUTE).toContain("window.maestro.project.openClosedManagers.set(draft)");
  });

  it("offers the three modes and lets an epic be removed from the always-list", () => {
    for (const mode of ['"ask"', '"auto"', '"never"']) expect(ROUTE).toContain(`value: ${mode}`);
    expect(ROUTE).toContain("from always open");
    expect(ROUTE).toContain("draft.always.filter((s) => s !== slug)");
  });

  it("states that the answer is not an approval and a plain note never opens a manager", () => {
    const text = flat(ROUTE);
    expect(text).toContain("A plain note never opens a manager");
    expect(text).toContain("is not an approval of any commit, merge or push");
  });

  it("mounts the card in the managers section, and resets it with the project", () => {
    expect(ROUTE).toMatch(/<Fragment key=\{viewedRoot\}>[^]*<OpenClosedManagersCard viewedRoot=[^]*<\/Fragment>/);
  });
});
