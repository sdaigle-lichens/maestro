// The dev-stub install report (the browser-only mock behind `?project=maestro`) must list the hooks a
// real install registers. It used to hand-copy the list and had drifted by four hooks; it now reads
// HOOK_REGISTRATIONS from the pure core module, and this fails if that stops being true.

import { afterEach, describe, expect, it, vi } from "vitest";

import { HOOK_REGISTRATIONS as INSTALL_REGISTRATIONS } from "../../src/core/install.js";
import { HOOK_REGISTRATIONS } from "../../src/core/hook-registrations.js";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("dev-stub install report hooks", () => {
  it("install.ts exposes the same list object the pure module defines", () => {
    expect(INSTALL_REGISTRATIONS).toBe(HOOK_REGISTRATIONS);
  });

  it("registered hooks equal the install's registration ids, in order", async () => {
    vi.stubGlobal("window", { location: { search: "?project=maestro" } });
    const { maestroInstall } = await import("../../src/renderer/src/dev-stub/maestro-install.js");
    const status = await maestroInstall.install.status();
    expect(status.hooksRegistered).toEqual(INSTALL_REGISTRATIONS.map((reg) => reg.id));
    expect(status.hooksMissing).toEqual([]);
  });
});
