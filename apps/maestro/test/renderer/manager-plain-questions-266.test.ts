// `266`: the /maestro page card for the manager plain questions setting. No jsdom here, so the wiring is
// pinned at source level, like the other renderer tests.

import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const ROUTE = readFileSync(
  fileURLToPath(new URL("../../src/renderer/src/routes/maestro.tsx", import.meta.url)),
  "utf8"
);

describe("the manager plain questions card on /maestro (266)", () => {
  it("reads and saves through the plain-questions IPC and re-renders from the returned view", () => {
    expect(ROUTE).toContain("window.maestro.data.managerPlainQuestions()");
    expect(ROUTE).toContain("window.maestro.project.managerPlainQuestions.set({ enabled })");
    expect(ROUTE).toContain("setView(res.value)");
  });

  it("labels the toggle exactly", () => {
    expect(ROUTE).toContain('aria-label="Epic managers ask questions as plain text"');
  });

  it("mounts beside the manager channels card only when installed and a project is viewed", () => {
    expect(ROUTE).toContain(
      "{status?.installed && viewedRoot && <ManagerChannelsCard key={viewedRoot} viewedRoot={viewedRoot} />}"
    );
    expect(ROUTE).toContain(
      "{status?.installed && viewedRoot && <ManagerPlainQuestionsCard key={viewedRoot} viewedRoot={viewedRoot} />}"
    );
  });
});
