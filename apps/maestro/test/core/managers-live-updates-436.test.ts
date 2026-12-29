// `436` A2: the early re-read after an older view of a transcript, on fake timers. No herdr runs. Unit only.

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

import type { ManagersSnapshot } from "../../src/core/contracts.js";
import {
  OLDER_VIEW_MAX_REREADS,
  OLDER_VIEW_REREAD_MS,
  olderViewRereads,
  rereadManager,
} from "../../src/core/managers-live-updates.js";
import { MANAGER_QUESTION_MARKER } from "../../src/core/manager-question-gate.js";
import { createQuestionMemory } from "../../src/core/manager-question-memory.js";
import type { ManagerMessage, TranscriptCache } from "../../src/core/managers.js";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

function setup() {
  const rereads: string[] = [];
  const driver = olderViewRereads({ reread: async (key) => void rereads.push(key) });
  return { rereads, driver };
}

describe("the early re-read after an older view (436 A2)", () => {
  it("re-reads once, OLDER_VIEW_REREAD_MS after an older view, not before", async () => {
    const { rereads, driver } = setup();
    driver.report("k", true);
    await vi.advanceTimersByTimeAsync(OLDER_VIEW_REREAD_MS - 1);
    expect(rereads).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(rereads).toEqual(["k"]);
    driver.stop();
  });

  it("keeps one pending re-read per manager, and stops after OLDER_VIEW_MAX_REREADS in a row", async () => {
    const { rereads, driver } = setup();
    for (let i = 0; i < OLDER_VIEW_MAX_REREADS + 2; i++) {
      driver.report("k", true);
      driver.report("k", true);
      await vi.advanceTimersByTimeAsync(OLDER_VIEW_REREAD_MS);
    }
    expect(rereads).toEqual(Array(OLDER_VIEW_MAX_REREADS).fill("k"));
    driver.stop();
  });

  it("a read that is not older cancels the pending re-read and resets the count; managers are separate", async () => {
    const { rereads, driver } = setup();
    driver.report("a", true);
    driver.report("b", true);
    driver.report("a", false);
    await vi.advanceTimersByTimeAsync(OLDER_VIEW_REREAD_MS);
    expect(rereads).toEqual(["b"]);
    for (let i = 0; i < OLDER_VIEW_MAX_REREADS; i++) {
      driver.report("b", true);
      await vi.advanceTimersByTimeAsync(OLDER_VIEW_REREAD_MS);
    }
    expect(rereads.filter((k) => k === "b")).toHaveLength(OLDER_VIEW_MAX_REREADS);
    driver.report("b", false);
    driver.report("b", true);
    await vi.advanceTimersByTimeAsync(OLDER_VIEW_REREAD_MS);
    expect(rereads.filter((k) => k === "b")).toHaveLength(OLDER_VIEW_MAX_REREADS + 1);
    driver.stop();
  });

  it("stop cancels what is pending and schedules nothing more; a failing re-read is swallowed", async () => {
    const failing = olderViewRereads({
      reread: () => {
        throw new Error("boom");
      },
    });
    failing.report("k", true);
    await vi.advanceTimersByTimeAsync(OLDER_VIEW_REREAD_MS);
    failing.stop();
    const { rereads, driver } = setup();
    driver.report("k", true);
    driver.stop();
    driver.report("k", true);
    await vi.advanceTimersByTimeAsync(OLDER_VIEW_REREAD_MS * 2);
    expect(rereads).toEqual([]);
  });

  it("the question memory's verdicts drive it: an older view schedules, the recovered read cancels", async () => {
    const { rereads, driver } = setup();
    const mem = createQuestionMemory({ onView: (k, older) => driver.report(k, older) });
    const q: ManagerMessage = {
      type: "assistant",
      uuid: "q1",
      message: { content: `${MANAGER_QUESTION_MARKER}\nShip?` },
      timestamp: "2026-12-29T14:30:10.000Z",
    };
    const a0: ManagerMessage = {
      type: "assistant",
      uuid: "a0",
      message: { content: "x" },
      timestamp: "2026-12-29T14:30:00.000Z",
    };
    mem.observe("k", "s", [a0, q]);
    mem.observe("k", "s", [a0]);
    mem.observe("k", "s", [a0, q]);
    await vi.advanceTimersByTimeAsync(OLDER_VIEW_REREAD_MS);
    expect(rereads).toEqual([]);
    mem.observe("k", "s", [a0]);
    await vi.advanceTimersByTimeAsync(OLDER_VIEW_REREAD_MS);
    expect(rereads).toEqual(["k"]);
    driver.stop();
  });
});

describe("rereadManager (436 A2)", () => {
  it("waits for a refresh in flight, drops the manager's cached transcript, refreshes and notifies its page", async () => {
    const order: string[] = [];
    let release!: () => void;
    const running = new Promise<void>((r) => (release = r));
    let inFlight: Promise<unknown> | null = running.then(() => {
      order.push("in-flight done");
      inFlight = null;
    });
    const transcripts = { delete: (k: string) => void order.push(`drop ${k}`) } as unknown as TranscriptCache;
    const snapshot = { avatars: [] } as unknown as ManagersSnapshot;
    const done = rereadManager("k", {
      transcripts,
      inFlight: () => inFlight,
      refresh: async () => {
        order.push("refresh");
        return snapshot;
      },
      notify: (keys) => void order.push(`notify ${keys.join(",")}`),
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(order).toEqual([]);
    release();
    expect(await done).toBe(snapshot);
    expect(order).toEqual(["in-flight done", "drop k", "refresh", "notify k"]);
  });
});
