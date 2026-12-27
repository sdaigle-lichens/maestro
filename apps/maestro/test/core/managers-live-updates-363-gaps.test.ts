// `363` gap fill: driver edge cases the first file does not pin down (fixed debounce window, two panes in one
// window, two windows, stop while pending, a pane set changed while down, an empty set, a connect that throws,
// restart, refreshPanes with a moved manager and with no current snapshot). Fake source, fake timers. Unit only.

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

import type { ManagersSnapshot } from "../../src/core/contracts.js";
import type { HerdrEventHandlers, HerdrEventSource } from "../../src/core/herdr-client.js";
import {
  EVENT_DEBOUNCE_MS,
  MANAGERS_FALLBACK_POLL_MS,
  managersLiveUpdates,
  refreshPanes,
  type ManagersLiveUpdatesOptions,
} from "../../src/core/managers-live-updates.js";
import type { TranscriptCache } from "../../src/core/managers.js";

function fakeSource() {
  let handlers: HerdrEventHandlers | null = null;
  const watches: string[][] = [];
  let connects = 0;
  let closed = 0;
  const connect = (h: HerdrEventHandlers): HerdrEventSource => {
    connects += 1;
    handlers = h;
    return { watch: (ids) => void watches.push([...ids]), close: () => void (closed += 1) };
  };
  return {
    connect,
    watches,
    connects: () => connects,
    closed: () => closed,
    event: (paneId: string, agentStatus: string | null = "idle") => handlers!.onEvent({ paneId, agentStatus }),
    state: (s: "live" | "unavailable") => handlers!.onState(s),
  };
}

function setup(panes: string[] = ["w1:p1"], over: Partial<ManagersLiveUpdatesOptions> = {}) {
  const src = fakeSource();
  const refreshes: (string[] | null)[] = [];
  let current = panes;
  const driver = managersLiveUpdates({
    connect: src.connect,
    refresh: async (ids) => void refreshes.push(ids),
    managerPanes: () => current,
    ...over,
  });
  return { src, refreshes, driver, setPanes: (p: string[]) => (current = p) };
}

const settle = () => vi.advanceTimersByTimeAsync(0);

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("managersLiveUpdates gaps (363)", () => {
  it("the debounce window is fixed at the first event: later events do not push the flush back", async () => {
    const { src, refreshes, driver } = setup();
    driver.start();
    await settle();
    src.state("live");
    await settle();
    refreshes.length = 0;
    src.event("w1:p1");
    for (let i = 0; i < 5; i++) {
      await vi.advanceTimersByTimeAsync(40);
      src.event("w1:p1");
    }
    // 200 ms after the first event, a new event each 40 ms: still one window, closing at 250 ms.
    await vi.advanceTimersByTimeAsync(EVENT_DEBOUNCE_MS - 1 - 200);
    expect(refreshes).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(refreshes).toEqual([["w1:p1"]]);
    driver.stop();
  });

  it("two manager panes in one window give one refresh with both ids, sorted", async () => {
    const { src, refreshes, driver } = setup(["w1:p1", "w1:p2"]);
    driver.start();
    await settle();
    src.state("live");
    await settle();
    refreshes.length = 0;
    src.event("w1:p2");
    src.event("w1:p1");
    await vi.advanceTimersByTimeAsync(EVENT_DEBOUNCE_MS);
    expect(refreshes).toEqual([["w1:p1", "w1:p2"]]);
    driver.stop();
  });

  it("a burst that spans two windows gives two refreshes", async () => {
    const { src, refreshes, driver } = setup();
    driver.start();
    await settle();
    src.state("live");
    await settle();
    refreshes.length = 0;
    src.event("w1:p1");
    await vi.advanceTimersByTimeAsync(EVENT_DEBOUNCE_MS);
    src.event("w1:p1");
    await vi.advanceTimersByTimeAsync(EVENT_DEBOUNCE_MS);
    expect(refreshes).toEqual([["w1:p1"], ["w1:p1"]]);
    driver.stop();
  });

  it("stop cancels an event still inside its debounce window", async () => {
    const { src, refreshes, driver } = setup();
    driver.start();
    await settle();
    src.state("live");
    await settle();
    refreshes.length = 0;
    src.event("w1:p1");
    driver.stop();
    await vi.advanceTimersByTimeAsync(EVENT_DEBOUNCE_MS * 4);
    expect(refreshes).toEqual([]);
  });

  it("a pane set changed while down is connected with the backoff timer, and not earlier", async () => {
    const { src, refreshes, driver, setPanes } = setup(["w1:p1"]);
    driver.start();
    await settle();
    await vi.advanceTimersByTimeAsync(MANAGERS_FALLBACK_POLL_MS - 500);
    src.state("unavailable"); // reconnect due 1 s later; the poll at 15 s runs first
    setPanes(["w1:p1", "w2:p5"]);
    const before = src.watches.length;
    refreshes.length = 0;
    await vi.advanceTimersByTimeAsync(900);
    expect(refreshes).toEqual([null]);
    expect(src.watches.length).toBe(before);
    await vi.advanceTimersByTimeAsync(100);
    expect(src.watches.length).toBe(before + 1);
    expect(src.watches.at(-1)).toEqual(["w1:p1", "w2:p5"]);
    driver.stop();
  });

  it("an empty manager set never opens a watch, and the backstop poll keeps running", async () => {
    const { src, refreshes, driver } = setup([]);
    driver.start();
    await vi.advanceTimersByTimeAsync(MANAGERS_FALLBACK_POLL_MS * 4);
    src.state("unavailable");
    await vi.advanceTimersByTimeAsync(MANAGERS_FALLBACK_POLL_MS);
    expect(src.watches).toEqual([]);
    expect(refreshes.every((r) => r === null)).toBe(true);
    expect(refreshes.length).toBeGreaterThanOrEqual(4);
    driver.stop();
  });

  it("going live during backoff cancels the pending reconnect", async () => {
    const { src, driver } = setup(["w1:p1"]);
    driver.start();
    await settle();
    expect(src.watches).toHaveLength(1);
    src.state("unavailable");
    await vi.advanceTimersByTimeAsync(500);
    src.state("live");
    await vi.advanceTimersByTimeAsync(5000);
    expect(src.watches).toHaveLength(1);
    driver.stop();
  });

  it("a connect that throws does not throw from start, and the backstop poll still runs", async () => {
    const { refreshes, driver } = setup(["w1:p1"], {
      connect: () => {
        throw new Error("no socket");
      },
    });
    expect(() => driver.start()).not.toThrow();
    await settle();
    expect(refreshes).toEqual([null]);
    await vi.advanceTimersByTimeAsync(MANAGERS_FALLBACK_POLL_MS);
    expect(refreshes).toEqual([null, null]);
    driver.stop();
  });

  it("stop then start opens a new connection and watches again", async () => {
    const src = fakeSource();
    const driver = managersLiveUpdates({
      connect: src.connect,
      refresh: async () => undefined,
      managerPanes: () => ["w1:p1"],
    });
    driver.start();
    await settle();
    driver.stop();
    driver.start();
    await settle();
    expect(src.connects()).toBe(2);
    expect(src.watches.at(-1)).toEqual(["w1:p1"]);
    expect(src.closed()).toBe(1);
    driver.stop();
  });
});

const avatar = (key: string, paneId: string) =>
  ({
    key,
    slug: "s",
    projectName: "p",
    projectRoot: "/p",
    paneId,
    initials: "S",
    color: "#000000",
    state: "waiting",
    needsYou: false,
    unread: false,
    rerunSetManager: false,
  }) as const;

describe("refreshPanes gaps (363)", () => {
  it("a manager that moved to another pane is notified only under its new pane", async () => {
    const before: ManagersSnapshot = { herdr: "ok", avatars: [avatar("/p#a", "w1:p1")], notRunning: [] };
    const after: ManagersSnapshot = { herdr: "ok", avatars: [avatar("/p#a", "w1:p3")], notRunning: [] };
    const notified: string[][] = [];
    const deps = {
      current: () => before,
      transcripts: new Map() as TranscriptCache,
      refresh: async () => after,
      notify: (k: string[]) => notified.push(k),
    };
    await refreshPanes(["w1:p1"], deps);
    expect(notified).toEqual([]);
    await refreshPanes(["w1:p3"], deps);
    expect(notified).toEqual([["/p#a"]]);
  });

  it("several manager panes in one call notify all their keys in one push", async () => {
    const snap: ManagersSnapshot = {
      herdr: "ok",
      avatars: [avatar("/p#a", "w1:p1"), avatar("/p#b", "w1:p2"), avatar("/p#c", "w1:p9")],
      notRunning: [],
    };
    const notified: string[][] = [];
    await refreshPanes(["w1:p2", "w1:p1"], {
      current: () => snap,
      transcripts: new Map(),
      refresh: async () => snap,
      notify: (k) => notified.push(k),
    });
    expect(notified).toEqual([["/p#a", "/p#b"]]);
  });

  it("with no current snapshot nothing is dropped, and the new snapshot still names its managers", async () => {
    const snap: ManagersSnapshot = { herdr: "ok", avatars: [avatar("/p#a", "w1:p1")], notRunning: [] };
    const transcripts: TranscriptCache = new Map();
    transcripts.set("/p#a", {
      sessionId: "x",
      agentStatus: "idle",
      title: "t",
      readAt: Date.now(),
      facts: { openQuestion: false, lastMessageId: "m1" },
    } as never);
    const notified: string[][] = [];
    await refreshPanes(["w1:p1"], {
      current: () => null,
      transcripts,
      refresh: async () => snap,
      notify: (k) => notified.push(k),
    });
    expect(transcripts.has("/p#a")).toBe(true);
    expect(notified).toEqual([["/p#a"]]);
  });
});
