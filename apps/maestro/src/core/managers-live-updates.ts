// `363`: keeps the managers rail fresh from herdr's agent-status events, with a backstop poll. One driver for the
// whole app (main/managers-rail.ts wires it). Everything about timing lives here: the debounce of an event burst,
// the 15 s backstop poll (in both modes), the reconnect backoff and the refresh when the subscription goes live.
// The socket, framing and handshake are herdr-events.ts's (`HerdrEventSource`); refreshing and notifying are the
// caller's (`refresh`, `refreshPanes`). Timers are injected so tests run on fake ones.

import type { ManagersSnapshot } from "./contracts.js";
import type { HerdrEventHandlers, HerdrEventSource } from "./herdr-events.js";
import type { TranscriptCache } from "./managers.js";

/** Events for watched panes inside this window after the first one give one refresh. */
export const EVENT_DEBOUNCE_MS = 250;
/** The backstop poll, live or not (`363` q004): it finds new managers, and keeps the rail updating when down. */
export const MANAGERS_FALLBACK_POLL_MS = 15_000;
/** Reconnect waits: 1 s, 2 s, 4 s, ... capped at 30 s, reset when the subscription goes live. */
export const RECONNECT_BASE_MS = 1000;
export const RECONNECT_MAX_MS = 30_000;

export interface LiveTimers {
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

const realTimers: LiveTimers = {
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

export interface ManagersLiveUpdatesOptions {
  /** Opens the event source with the driver's handlers (`nodeHerdrEvents` in the app, a fake in tests). */
  connect(handlers: HerdrEventHandlers): HerdrEventSource;
  /**
   * One refresh. `null`: the backstop poll. A pane list: herdr reported (or may have missed) a change for those
   * manager panes, so their cached transcripts are stale and an open page should reload (`refreshPanes`).
   */
  refresh(paneIds: string[] | null): Promise<unknown>;
  /** The panes of the managers the rail shows now; read after every refresh. */
  managerPanes(): string[];
  timers?: LiveTimers;
}

export interface ManagersLiveUpdates {
  start(): void;
  stop(): void;
  /**
   * `442`: hand herdr the current `managerPanes()` now, not after the next refresh: the manager page's worker tabs
   * changed the watched set. The same set changes nothing.
   */
  resync(): void;
}

/**
 * `442`: an event batch split between the rail's managers and the worker tabs a manager page shows. `managers` go to
 * `refreshPanes` as before; `workers` only reload their open tab, so a worker's event never re-reads a manager's
 * transcript. A pane that is both a manager's and a shown worker's (it should not be) counts as the manager's.
 */
export function splitEventPanes<W>(
  paneIds: readonly string[],
  managerPanes: readonly string[],
  workersOnPane: (paneId: string) => W[]
): { managers: string[]; workers: W[] } {
  const managerSet = new Set(managerPanes);
  const managers: string[] = [];
  const workers: W[] = [];
  for (const id of paneIds) {
    if (managerSet.has(id)) managers.push(id);
    else workers.push(...workersOnPane(id));
  }
  return { managers, workers };
}

function sameSet(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((x, i) => x === b[i]);
}

export function managersLiveUpdates(opts: ManagersLiveUpdatesOptions): ManagersLiveUpdates {
  const timers = opts.timers ?? realTimers;
  let source: HerdrEventSource | null = null;
  let running = false;
  /** The set last handed to `source.watch` (sorted, unique). */
  let watched: string[] = [];
  let mode: "idle" | "connecting" | "live" | "down" = "idle";
  let backoff = RECONNECT_BASE_MS;
  let pollTimer: unknown = null;
  let reconnectTimer: unknown = null;
  let debounceTimer: unknown = null;
  const pending = new Set<string>();

  const clear = (handle: unknown): null => {
    if (handle !== null) timers.clearTimeout(handle);
    return null;
  };

  /** After every refresh: hand herdr the current manager panes. The same set changes nothing (no reconnect). */
  const syncWatch = (): void => {
    if (!running || !source) return;
    let next: string[];
    try {
      next = [...new Set(opts.managerPanes())].sort();
    } catch {
      return;
    }
    if (next.length === 0) {
      reconnectTimer = clear(reconnectTimer);
      backoff = RECONNECT_BASE_MS;
      if (watched.length > 0 || mode !== "idle") source.watch([]);
      watched = [];
      mode = "idle";
      return;
    }
    if (sameSet(next, watched) && mode !== "idle") return;
    watched = next;
    if (mode === "down" && reconnectTimer !== null) return; // the backoff timer connects with the new set
    mode = "connecting";
    source.watch(watched);
  };

  const run = (paneIds: string[] | null): void => {
    if (!running) return;
    let p: Promise<unknown>;
    try {
      p = opts.refresh(paneIds);
    } catch (err) {
      p = Promise.reject(err);
    }
    void p.catch(() => undefined).then(syncWatch);
  };

  const schedulePoll = (): void => {
    pollTimer = clear(pollTimer);
    if (!running) return;
    pollTimer = timers.setTimeout(() => {
      pollTimer = null;
      run(null);
      schedulePoll();
    }, MANAGERS_FALLBACK_POLL_MS);
  };

  const flush = (): void => {
    debounceTimer = null;
    const panes = [...pending].sort();
    pending.clear();
    if (panes.length > 0) run(panes);
  };

  const handlers: HerdrEventHandlers = {
    onEvent(event) {
      if (!running || !watched.includes(event.paneId)) return; // not a known manager: dropped before any read
      pending.add(event.paneId);
      if (debounceTimer === null) debounceTimer = timers.setTimeout(flush, EVENT_DEBOUNCE_MS);
    },
    onState(state) {
      if (!running || mode === "idle") return;
      if (state === "live") {
        reconnectTimer = clear(reconnectTimer);
        backoff = RECONNECT_BASE_MS;
        mode = "live";
        // Changes made while the stream was down or being replaced were never delivered: refresh every watched
        // pane once. Its syncWatch sees the same set and does not reconnect.
        run([...watched]);
        return;
      }
      mode = "down";
      reconnectTimer = clear(reconnectTimer);
      const wait = backoff;
      backoff = Math.min(backoff * 2, RECONNECT_MAX_MS);
      reconnectTimer = timers.setTimeout(() => {
        reconnectTimer = null;
        if (!running || !source || mode !== "down" || watched.length === 0) return;
        mode = "connecting";
        source.watch(watched);
      }, wait);
    },
  };

  return {
    start() {
      if (running) return;
      running = true;
      try {
        source = opts.connect(handlers);
      } catch {
        source = null; // no subscription at all: the backstop poll alone keeps the rail updating
      }
      run(null);
      schedulePoll();
    },
    stop() {
      running = false;
      pollTimer = clear(pollTimer);
      reconnectTimer = clear(reconnectTimer);
      debounceTimer = clear(debounceTimer);
      pending.clear();
      try {
        source?.close();
      } catch {
        // closing never matters more than stopping
      }
      source = null;
      watched = [];
      mode = "idle";
      backoff = RECONNECT_BASE_MS;
    },
    resync() {
      syncWatch();
    },
  };
}

// ── 436 A2: the early re-read after an older view ───────────────────────────────────────────────────

/** How long after an older view of a transcript (`manager-question-memory.ts`) the manager is read again. */
export const OLDER_VIEW_REREAD_MS = 1500;
/** The most early re-reads in a row for one manager; a read that is not older resets the count. */
export const OLDER_VIEW_MAX_REREADS = 3;

export interface OlderViewRereadsOptions {
  /** Reads the manager again (main: drop its cached transcript, refresh, notify its page). */
  reread(key: string): Promise<unknown>;
  timers?: LiveTimers;
}

export interface OlderViewRereads {
  /** Each read's verdict, from the question memory's `onView`. */
  report(key: string, olderView: boolean): void;
  stop(): void;
}

/**
 * `436` A2: right after a channel event, the SDK's reader returns an older view of the transcript for a few
 * seconds. When a read looks older than the previous one, the manager is read again OLDER_VIEW_REREAD_MS later
 * instead of at the next refresh, at most OLDER_VIEW_MAX_REREADS times in a row; one re-read is pending at a time
 * per manager. A read that is not older cancels a pending re-read and resets the count.
 */
export function olderViewRereads(opts: OlderViewRereadsOptions): OlderViewRereads {
  const timers = opts.timers ?? realTimers;
  const state = new Map<string, { count: number; timer: unknown }>();
  let running = true;
  return {
    report(key, olderView) {
      const current = state.get(key);
      if (!olderView) {
        if (current?.timer != null) timers.clearTimeout(current.timer);
        state.delete(key);
        return;
      }
      if (!running || current?.timer != null) return;
      const count = current?.count ?? 0;
      if (count >= OLDER_VIEW_MAX_REREADS) return;
      const entry: { count: number; timer: unknown } = { count: count + 1, timer: null };
      entry.timer = timers.setTimeout(() => {
        entry.timer = null;
        if (!running) return;
        let p: Promise<unknown>;
        try {
          p = opts.reread(key);
        } catch (err) {
          p = Promise.reject(err);
        }
        void p.catch(() => undefined);
      }, OLDER_VIEW_REREAD_MS);
      state.set(key, entry);
    },
    stop() {
      running = false;
      for (const entry of state.values()) if (entry.timer != null) timers.clearTimeout(entry.timer);
      state.clear();
    },
  };
}

/**
 * `436` A2: the early re-read of one manager. Waits for any refresh already running (it may hold the older read),
 * drops the manager's cached transcript and starts a refresh in the same step, then names the manager to `notify`
 * so an open page reads again too.
 */
export async function rereadManager(
  key: string,
  deps: Pick<RefreshPanesDeps, "transcripts" | "inFlight" | "refresh" | "notify">
): Promise<ManagersSnapshot> {
  for (let running = deps.inFlight?.() ?? null; running; running = deps.inFlight?.() ?? null) {
    await running.catch(() => undefined);
  }
  deps.transcripts.delete(key);
  const next = await deps.refresh();
  deps.notify([key]);
  return next;
}

/** The keys of the managers whose panes are in `paneIds`. */
export function managerKeysForPanes(snapshot: ManagersSnapshot | null, paneIds: string[]): string[] {
  if (!snapshot) return [];
  const panes = new Set(paneIds);
  return snapshot.avatars.filter((a) => panes.has(a.paneId)).map((a) => a.key);
}

export interface RefreshPanesDeps {
  /** The snapshot before this refresh (main's cache), or null. Read after any refresh in flight has ended. */
  current(): ManagersSnapshot | null;
  transcripts: TranscriptCache;
  /**
   * The refresh running now, or null. `refreshPanes` waits until none runs: one that started before the event may
   * have read the transcript before the new message, and would put that old read back into the cache.
   */
  inFlight?(): Promise<unknown> | null;
  /**
   * Starts a refresh. Must start synchronously when none is in flight (`refreshManagers`), so nothing can read
   * the transcripts between the cache drop and this refresh.
   */
  refresh(): Promise<ManagersSnapshot>;
  /** The open manager pages for these keys should reload. */
  notify(keys: string[]): void;
}

/**
 * An event-driven refresh for some manager panes. Waits for any refresh already running, then drops these panes'
 * cached transcripts and starts a refresh in the same step, so a fast turn (idle, working, idle inside one debounce
 * window: the status and title end where they started) still re-reads the transcript, and a refresh that began
 * before the event cannot put an older read back afterwards (`363` round 3: the rail's badge, not only the page).
 * Then names the managers to `notify` whether or not the snapshot changed: a page whose snapshot looks the same
 * still has a new message to show.
 */
export async function refreshPanes(paneIds: string[], deps: RefreshPanesDeps): Promise<ManagersSnapshot> {
  for (let running = deps.inFlight?.() ?? null; running; running = deps.inFlight?.() ?? null) {
    await running.catch(() => undefined);
  }
  for (const key of managerKeysForPanes(deps.current(), paneIds)) deps.transcripts.delete(key);
  const next = await deps.refresh();
  const keys = managerKeysForPanes(next, paneIds);
  if (keys.length > 0) deps.notify(keys);
  return next;
}
