// `251`: the /maestro page edits auto_spawn_workers and max_parallel_workers. No jsdom here, so the
// wiring is pinned at source level, like the other renderer tests; the number check is a pure function.

import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseMaxParallelWorkers } from "../../src/renderer/src/utils/manager-spawn";

const ROUTE = readFileSync(
  fileURLToPath(new URL("../../src/renderer/src/components/maestro-settings/managers-section.tsx", import.meta.url)),
  "utf8"
);

describe("the worker spawning card on /maestro (251)", () => {
  it("reads and saves through the manager-spawn IPC and re-renders from the returned value", () => {
    expect(ROUTE).toContain("window.maestro.data.managerSpawn()");
    expect(ROUTE).toContain("window.maestro.project.managerSpawn.set(value)");
    // `313`: loaded and saved through the shared settings-slice hook; the draft is rebuilt from main's returned value.
    expect(ROUTE).toContain("useSettingsSlice<ManagerSpawnData, { auto: boolean; maxText: string }>(");
    expect(ROUTE).toContain(
      "toDraft: (value) => ({ auto: value.autoSpawnWorkers, maxText: String(value.maxParallelWorkers) }),"
    );
  });

  it("offers the toggle and the number input with a minimum of 1", () => {
    expect(ROUTE).toContain('aria-label="Start ready tasks automatically"');
    expect(ROUTE).toContain('aria-label="Maximum parallel workers"');
    expect(ROUTE).toContain("min={1}");
  });

  it("blocks Save while the number is invalid", () => {
    expect(ROUTE).toContain("disabled={busy || !dirty || !parsed.ok}");
  });

  it("mounts only when the runtime is installed and a project is viewed, and resets with the project", () => {
    expect(ROUTE).toContain("if (!status?.installed || !viewedRoot) return null;");
    expect(ROUTE).toMatch(/<Fragment key=\{viewedRoot\}>[^]*<ManagerSpawnCard viewedRoot=[^]*<\/Fragment>/);
  });
});

describe("parseMaxParallelWorkers (251)", () => {
  it("accepts whole numbers of 1 or more, trimmed", () => {
    expect(parseMaxParallelWorkers("1")).toEqual({ ok: true, value: 1 });
    expect(parseMaxParallelWorkers(" 12 ")).toEqual({ ok: true, value: 12 });
  });

  it.each(["", "0", "-3", "2.5", "abc", "1e3", "99999999999999999999"])("rejects %j", (text) => {
    expect(parseMaxParallelWorkers(text).ok).toBe(false);
  });
});
