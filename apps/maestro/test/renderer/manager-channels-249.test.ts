// `249`: the /maestro page card for the manager channels setting. No jsdom here, so the wiring is
// pinned at source level, like the other renderer tests.

import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const ROUTE = readFileSync(
  fileURLToPath(new URL("../../src/renderer/src/routes/maestro.tsx", import.meta.url)),
  "utf8"
);

describe("the manager channels card on /maestro (249)", () => {
  it("reads and saves through the manager-channels IPC and re-renders from the returned view", () => {
    expect(ROUTE).toContain("window.maestro.data.managerChannels()");
    expect(ROUTE).toContain("window.maestro.project.managerChannels.set({ enabled })");
    expect(ROUTE).toContain("setView(res.value)");
  });

  it("labels the toggle exactly", () => {
    expect(ROUTE).toContain('aria-label="Improve manager-worker communication with channels"');
  });

  it("shows the notices, both warnings and the manual command from the view", () => {
    expect(ROUTE).toContain("{view.dialogNotice}");
    expect(ROUTE).toContain("{view.policyNotice}");
    expect(ROUTE).toContain("view.marketplaceWarning &&");
    expect(ROUTE).toContain("view.blockedWarning &&");
    expect(ROUTE).toContain("view.manualCommand");
    expect(ROUTE).not.toContain("launchPrefix");
  });

  it("mounts only when the runtime is installed and a project is viewed", () => {
    expect(ROUTE).toContain(
      "{status?.installed && viewedRoot && <ManagerChannelsCard key={viewedRoot} viewedRoot={viewedRoot} />}"
    );
  });
});
