// `363`: the managers rail's live-update driver with a fake herdr event source and fake timers: the debounce,
// the unrelated-pane filter, the 15 s backstop poll, the reconnect backoff, the refresh when the subscription
// goes live, and the fast turn (idle, working, idle inside one debounce window). No herdr runs. Unit only.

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

/** A fake event source: records each watch, and lets the test push events and states. */
function fakeSource() {
  let handlers: HerdrEventHandlers | null = null;
  const watches: string[][] = [];
  let closed = 0;
  const connect = (h: HerdrEventHandlers): HerdrEventSource => {
    handlers = h;
    return {
      watch: (ids) => void watches.push([...ids]),
      close: () => void (closed += 1),
    };
  };
  return {
    connect,
    watches,
    closed: () => closed,
    event: (paneId: string, agentStatus: string | null = "idle") => handlers!.onEvent({ paneId, agentStatus }),
    state: (s: "live" | "unavailable") => handlers!.onState(s),
  };
}

function setup(panes: string[] = ["w1:p1", "w1:p2"], over: Partial<ManagersLiveUpdatesOptions> = {}) {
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

/** Lets the refresh promise chain (refresh, then the watch sync) settle. */
const settle = () => vi.advanceTimersByTimeAsync(0);

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("managersLiveUpdates (363)", () => {
  it("polls once at start, then watches the manager panes", async () => {
    const { src, refreshes, driver } = setup();
    driver.start();
    await settle();
    expect(refreshes).toEqual([null]);
    expect(src.watches).toEqual([["w1:p1", "w1:p2"]]);
    driver.stop();
    expect(src.closed()).toBe(1);
  });

  it("a burst of events for one pane gives one refresh, for that pane", async () => {
    const { src, refreshes, driver } = setup();
    driver.start();
    await settle();
    src.state("live");
    await settle();
    refreshes.length = 0;
    for (const s of ["working", "working", "idle", "working"]) {
      src.event("w1:p1", s);
      await vi.advanceTimersByTimeAsync(40);
    }
    expect(refreshes).toEqual([]);
    await vi.advanceTimersByTimeAsync(EVENT_DEBOUNCE_MS);
    expect(refreshes).toEqual([["w1:p1"]]);
    driver.stop();
  });

  it("an event for a pane that is no known manager triggers no refresh and no transcript read", async () => {
    const reads: string[] = [];
    const transcripts: TranscriptCache = new Map();
    const { src, refreshes, driver } = setup(["w1:p1"], {
      refresh: async (ids) => {
        refreshes.push(ids);
        if (ids) reads.push(...ids);
      },
    });
    driver.start();
    await settle();
    src.state("live");
    await settle();
    refreshes.length = 0;
    reads.length = 0;
    src.event("w9:p9", "working");
    src.event("w9:p9", "idle");
    await vi.advanceTimersByTimeAsync(EVENT_DEBOUNCE_MS * 4);
    expect(refreshes).toEqual([]);
    expect(reads).toEqual([]);
    expect(transcripts.size).toBe(0);
    driver.stop();
  });

  it("polls every 15 s whether or not the subscription is live", async () => {
    const { src, refreshes, driver } = setup();
    driver.start();
    await settle();
    src.state("live");
    await settle();
    refreshes.length = 0;
    await vi.advanceTimersByTimeAsync(MANAGERS_FALLBACK_POLL_MS - 1);
    expect(refreshes).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(refreshes).toEqual([null]);
    src.state("unavailable");
    refreshes.length = 0;
    await vi.advanceTimersByTimeAsync(MANAGERS_FALLBACK_POLL_MS);
    expect(refreshes).toContainEqual(null);
    driver.stop();
  });

  it("unavailable reconnects with backoff 1 s, 2 s, 4 s ... capped at 30 s, reset when live", async () => {
    const { src, driver } = setup(["w1:p1"]);
    driver.start();
    await settle();
    expect(src.watches).toHaveLength(1);
    const waits: number[] = [];
    for (let i = 0; i < 7; i++) {
      src.state("unavailable");
      const before = src.watches.length;
      let waited = 0;
      while (src.watches.length === before) {
        await vi.advanceTimersByTimeAsync(500);
        waited += 500;
      }
      waits.push(waited);
      expect(src.watches.at(-1)).toEqual(["w1:p1"]);
    }
    expect(waits).toEqual([1000, 2000, 4000, 8000, 16000, 30000, 30000]);
    src.state("live");
    await settle();
    src.state("unavailable");
    const before = src.watches.length;
    await vi.advanceTimersByTimeAsync(1000);
    expect(src.watches.length).toBe(before + 1);
    driver.stop();
  });

  it("a poll while down does not reconnect ahead of the backoff", async () => {
    const { src, refreshes, driver } = setup(["w1:p1"]);
    driver.start();
    await settle();
    await vi.advanceTimersByTimeAsync(MANAGERS_FALLBACK_POLL_MS - 500);
    src.state("unavailable"); // reconnect due 1 s later, after the poll below
    const before = src.watches.length;
    refreshes.length = 0;
    await vi.advanceTimersByTimeAsync(900);
    expect(refreshes).toEqual([null]); // the poll ran ...
    expect(src.watches.length).toBe(before); // ... and did not reconnect
    await vi.advanceTimersByTimeAsync(100);
    expect(src.watches.length).toBe(before + 1);
    driver.stop();
  });

  it("going live refreshes every watched pane once, and that refresh does not reconnect", async () => {
    const { src, refreshes, driver } = setup();
    driver.start();
    await settle();
    refreshes.length = 0;
    src.state("live");
    await settle();
    expect(refreshes).toEqual([["w1:p1", "w1:p2"]]);
    expect(src.watches).toHaveLength(1);
    driver.stop();
  });

  it("a changed manager set re-watches; an empty set closes the watch", async () => {
    const { src, driver, setPanes } = setup(["w1:p1"]);
    driver.start();
    await settle();
    src.state("live");
    await settle();
    setPanes(["w1:p1", "w2:p5"]);
    await vi.advanceTimersByTimeAsync(MANAGERS_FALLBACK_POLL_MS);
    expect(src.watches.at(-1)).toEqual(["w1:p1", "w2:p5"]);
    setPanes([]);
    await vi.advanceTimersByTimeAsync(MANAGERS_FALLBACK_POLL_MS);
    expect(src.watches.at(-1)).toEqual([]);
    driver.stop();
  });

  it("a refresh that fails still keeps the poll and the watch going", async () => {
    const { src, driver } = setup(["w1:p1"], { refresh: () => Promise.reject(new Error("boom")) });
    driver.start();
    await settle();
    expect(src.watches).toEqual([["w1:p1"]]);
    driver.stop();
  });

  it("no callback after stop", async () => {
    const { src, refreshes, driver } = setup();
    driver.start();
    await settle();
    driver.stop();
    refreshes.length = 0;
    src.event("w1:p1");
    src.state("unavailable");
    await vi.advanceTimersByTimeAsync(MANAGERS_FALLBACK_POLL_MS * 2);
    expect(refreshes).toEqual([]);
  });
});

describe("the fast turn: idle, working, idle inside one debounce window (363 q004)", () => {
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
  const snap: ManagersSnapshot = {
    herdr: "ok",
    avatars: [avatar("/p#a", "w1:p1"), avatar("/p#b", "w1:p2")],
    notRunning: [],
  };

  it("re-reads that manager's transcript and names it for its open page though the snapshot is unchanged", async () => {
    const transcripts: TranscriptCache = new Map();
    const entry = (id: string) => ({
      sessionId: "x",
      agentStatus: "idle",
      title: "t",
      readAt: Date.now(),
      facts: { openQuestion: false, lastMessageId: id },
    });
    transcripts.set("/p#a", entry("m1"));
    transcripts.set("/p#b", entry("m9"));
    const notified: string[][] = [];
    let snapshots = 0;
    const src = fakeSource();
    const driver = managersLiveUpdates({
      connect: src.connect,
      refresh: (ids) =>
        ids
          ? refreshPanes(ids, {
              current: () => snap,
              transcripts,
              refresh: async () => {
                snapshots += 1;
                return snap; // the status ended where it started: the very same snapshot
              },
              notify: (keys) => notified.push(keys),
            })
          : Promise.resolve(snap),
      managerPanes: () => snap.avatars.map((a) => a.paneId),
    });
    driver.start();
    await settle();
    src.state("live");
    await settle();
    notified.length = 0;
    snapshots = 0;
    transcripts.set("/p#a", entry("m1"));
    transcripts.set("/p#b", entry("m9"));

    src.event("w1:p1", "idle");
    src.event("w1:p1", "working");
    await vi.advanceTimersByTimeAsync(100);
    src.event("w1:p1", "idle");
    await vi.advanceTimersByTimeAsync(EVENT_DEBOUNCE_MS);

    expect(snapshots).toBe(1);
    expect(notified).toEqual([["/p#a"]]);
    expect(transcripts.has("/p#a")).toBe(false); // the next snapshot reads it again, not the 30 s cached one
    expect(transcripts.has("/p#b")).toBe(true); // the other manager's cache is untouched
    driver.stop();
  });

  it("refreshPanes names no key for a pane that is no manager", async () => {
    const notified: string[][] = [];
    await refreshPanes(["w7:p7"], {
      current: () => snap,
      transcripts: new Map(),
      refresh: async () => snap,
      notify: (k) => notified.push(k),
    });
    expect(notified).toEqual([]);
  });
});

describe("an event during a running refresh still brings the badge up to date (363 round 3)", () => {
  const KEY = "/p#a";
  const PANE = "w1:p1";
  const READ_MS = 500;

  /**
   * A stand-in for main's rail: one in-flight refresh shared by callers (refreshManagers), and a transcript cache
   * that is reused while the status is unchanged (factsFor's rule). A transcript read takes READ_MS and returns
   * what the transcript held when the read began.
   */
  function fakeRail() {
    const transcripts: TranscriptCache = new Map();
    let transcript = "m1";
    let inFlight: Promise<ManagersSnapshot> | null = null;
    let snapshot: ManagersSnapshot | null = null;
    const seen = "m1";
    const snapshotOnce = async (): Promise<ManagersSnapshot> => {
      let lastId = transcripts.get(KEY)?.facts.lastMessageId ?? null;
      if (!transcripts.has(KEY)) {
        const read = transcript;
        await new Promise((r) => setTimeout(r, READ_MS));
        lastId = read;
        transcripts.set(KEY, {
          sessionId: "s",
          agentStatus: "idle",
          title: "t",
          readAt: Date.now(),
          facts: { openQuestion: false, lastMessageId: read },
        });
      }
      return {
        herdr: "ok",
        avatars: [
          {
            key: KEY,
            slug: "a",
            projectName: "p",
            projectRoot: "/p",
            paneId: PANE,
            initials: "A",
            color: "#000000",
            state: "waiting",
            needsYou: false,
            unread: lastId !== null && lastId !== seen,
            rerunSetManager: false,
          },
        ],
        notRunning: [],
      };
    };
    const refreshManagers = (): Promise<ManagersSnapshot> => {
      if (inFlight) return inFlight;
      inFlight = snapshotOnce()
        .then((s) => (snapshot = s))
        .finally(() => {
          inFlight = null;
        });
      return inFlight;
    };
    return {
      transcripts,
      refreshManagers,
      inFlight: () => inFlight,
      current: () => snapshot,
      badge: () => snapshot?.avatars[0]?.unread ?? null,
      write: (id: string) => (transcript = id),
    };
  }

  async function run(withInFlight: boolean) {
    const rail = fakeRail();
    const src = fakeSource();
    const driver = managersLiveUpdates({
      connect: src.connect,
      refresh: (ids) =>
        ids
          ? refreshPanes(ids, {
              current: rail.current,
              transcripts: rail.transcripts,
              ...(withInFlight ? { inFlight: rail.inFlight } : {}),
              refresh: rail.refreshManagers,
              notify: () => undefined,
            })
          : rail.refreshManagers(),
      managerPanes: () => rail.current()?.avatars.map((a) => a.paneId) ?? [],
    });
    driver.start();
    await vi.advanceTimersByTimeAsync(READ_MS);
    src.state("live");
    await vi.advanceTimersByTimeAsync(READ_MS + EVENT_DEBOUNCE_MS);
    expect(rail.badge()).toBe(false);

    // A refresh starts (here: the 15 s backstop poll) and reads the transcript before the new message.
    rail.transcripts.clear();
    await vi.advanceTimersByTimeAsync(MANAGERS_FALLBACK_POLL_MS - READ_MS * 2 - EVENT_DEBOUNCE_MS);
    expect(rail.inFlight()).not.toBeNull();
    // The fast turn lands while that read is running: idle, working, idle, with a new message.
    await vi.advanceTimersByTimeAsync(50);
    rail.write("m2");
    src.event(PANE, "working");
    src.event(PANE, "idle");
    // Within about a second: the debounce, the end of the running read, and one fresh read.
    await vi.advanceTimersByTimeAsync(EVENT_DEBOUNCE_MS + READ_MS * 2);
    const badge = rail.badge();
    driver.stop();
    return badge;
  }

  it("the badge shows the new message within about a second", async () => {
    expect(await run(true)).toBe(true);
  });

  it("without waiting for the running refresh, its old read is put back and the badge lags (why inFlight is passed)", async () => {
    expect(await run(false)).toBe(false);
  });
});
