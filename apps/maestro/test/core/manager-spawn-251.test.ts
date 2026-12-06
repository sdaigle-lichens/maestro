// `251`: the `auto_spawn_workers` and `max_parallel_workers` settings through the real readers and
// the `manager-spawn` slice merge in src/core/config.ts.

import { describe, it, expect } from "vitest";

import {
  mergeSlice,
  resolveAutoSpawnWorkers,
  resolveMaxParallelWorkers,
  DEFAULT_MAX_PARALLEL_WORKERS,
} from "../../src/core/config.js";
import type { MaestroConfigV3 } from "../../src/core/types.js";
import { defaultish } from "./fixtures/configs.js";

const cfg = (extra: Record<string, unknown>): MaestroConfigV3 => ({ ...defaultish, ...extra }) as MaestroConfigV3;

describe("auto_spawn_workers reader", () => {
  it("is off unless the boolean true", () => {
    expect(resolveAutoSpawnWorkers(null)).toBe(false);
    expect(resolveAutoSpawnWorkers(cfg({}))).toBe(false);
    expect(resolveAutoSpawnWorkers(cfg({ auto_spawn_workers: "true" }))).toBe(false);
    expect(resolveAutoSpawnWorkers(cfg({ auto_spawn_workers: 1 }))).toBe(false);
    expect(resolveAutoSpawnWorkers(cfg({ auto_spawn_workers: true }))).toBe(true);
  });
});

describe("max_parallel_workers reader", () => {
  it("defaults to 5 and accepts only whole numbers of at least 1", () => {
    expect(DEFAULT_MAX_PARALLEL_WORKERS).toBe(5);
    expect(resolveMaxParallelWorkers(null)).toBe(5);
    expect(resolveMaxParallelWorkers(cfg({}))).toBe(5);
    for (const bad of [0, -1, 2.5, "3", NaN, null, true]) {
      expect(resolveMaxParallelWorkers(cfg({ max_parallel_workers: bad }))).toBe(5);
    }
    expect(resolveMaxParallelWorkers(cfg({ max_parallel_workers: 1 }))).toBe(1);
    expect(resolveMaxParallelWorkers(cfg({ max_parallel_workers: 12 }))).toBe(12);
  });
});

describe("the manager-spawn slice", () => {
  it("writes both keys, and stores the defaults as absence", () => {
    const on = mergeSlice(defaultish, {
      sliceType: "manager-spawn",
      slice: { auto_spawn_workers: true, max_parallel_workers: 3 },
    });
    expect(on.auto_spawn_workers).toBe(true);
    expect(on.max_parallel_workers).toBe(3);
    const off = mergeSlice(on, {
      sliceType: "manager-spawn",
      slice: { auto_spawn_workers: false, max_parallel_workers: 5 },
    });
    expect("auto_spawn_workers" in off).toBe(false);
    expect("max_parallel_workers" in off).toBe(false);
  });

  it("re-validates the payload and leaves every other key alone", () => {
    const base = cfg({ approvals_in_manager: true, open_closed_managers: "auto" });
    const next = mergeSlice(base, {
      sliceType: "manager-spawn",
      slice: { auto_spawn_workers: "yes", max_parallel_workers: 0 } as never,
    });
    expect("auto_spawn_workers" in next).toBe(false);
    expect("max_parallel_workers" in next).toBe(false);
    expect(next.approvals_in_manager).toBe(true);
    expect(next.open_closed_managers).toBe("auto");
  });
});
