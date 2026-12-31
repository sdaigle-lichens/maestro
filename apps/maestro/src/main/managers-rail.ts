// `267`: the managers rail's main-process half. One driver for the whole app (not per window): herdr's
// agent-status events refresh a manager within about a second, and herdr's pane list is read every
// MANAGERS_POLL_MS as a backstop (`363`, core/managers-live-updates.ts). The snapshot is cached here so it
// survives a project switch (like the worktree log tabs, it is not following the open project; only its
// "Not running" group is), the transcript cache that
// keeps transcript reads to a changed pane or once per TRANSCRIPT_MAX_AGE_MS, and the seen record under
// userData. Every decision is in core/managers.ts; this file supplies state and side effects only.

import { app, BrowserWindow, clipboard, shell } from "electron";
import path from "node:path";

import type {
  ManagerCompletionsResult,
  ManagerAnswerResult,
  ManagerFocusResult,
  ManagerOpenReviewResult,
  ManagerPageResult,
  ManagerPickResult,
  ManagerReplyResult,
  ManagerStartLine,
  ManagersSnapshot,
  ManagerWorkersResult,
  WorkerActivity,
  WorkerConversationResult,
} from "../core/contracts.js";
import { nodeHerdr, type HerdrPane, type HerdrPort } from "../core/herdr-client.js";
import { nodeHerdrEvents } from "../core/herdr-events.js";
import {
  readMessagesFromEntries,
  readStoredMessages,
  readTranscriptEntries,
  storedTranscriptStamp,
} from "../core/index.js";
import { absorbedWatcher, cachedChainReader } from "../core/manager-absorbed.js";
import { liveWorkersOf } from "../core/manager-blocked-workers.js";
import { loadManagerCompletions } from "../core/manager-completions.js";
import { createQuestionMemory } from "../core/manager-question-memory.js";
import {
  answerManagerMenu,
  focusManager,
  loadManagerPage,
  openManagerReview,
  pickManagerOption,
  replyToManager,
} from "../core/manager-page.js";
import {
  MANAGERS_FALLBACK_POLL_MS,
  managersLiveUpdates,
  olderViewRereads,
  refreshPanes,
  rereadManager,
  splitEventPanes,
  type ManagersLiveUpdates,
} from "../core/managers-live-updates.js";
import { markSeen, readSeen, snapshotManagers, startLine, type TranscriptCache } from "../core/managers.js";
import {
  WORKER_STAMP_POLL_MS,
  focusWorker,
  loadManagerWorkers,
  loadWorkerConversation,
  workerStampWatcher,
  workerTranscriptStamp,
  type WatchedWorker,
} from "../core/worker-conversation.js";
import { IPC_EVENTS } from "../shared/ipc.js";
import { bundledAgentsDir } from "./bundled-assets.js";

/**
 * How often herdr's pane list is read while the app is open: the 15 s backstop, with the event subscription live or
 * not (`363` q004; it was 5 s before events, `267` q002). An event refreshes its manager within about a second.
 */
export const MANAGERS_POLL_MS = MANAGERS_FALLBACK_POLL_MS;

const herdr = nodeHerdr();

/** `454`: the app's one herdr port, for the other chats' checked send (session-logs.ts). Each call reads herdr afresh. */
export function railHerdr(): HerdrPort {
  return herdr;
}

/** `443`: herdr's pane list, shared by the session-log tails and the other-sessions list; read again after this long. */
const PANES_TTL_MS = 3000;
let panesCache: { at: number; panes: HerdrPane[] | null } | null = null;
let panesInFlight: Promise<HerdrPane[] | null> | null = null;

/** `443`: herdr's panes now (null: herdr unavailable), read at most once per `PANES_TTL_MS`. Never rejects. */
export function latestPanes(): Promise<HerdrPane[] | null> {
  if (panesCache && Date.now() - panesCache.at < PANES_TTL_MS) return Promise.resolve(panesCache.panes);
  panesInFlight ??= herdr
    .listPanes()
    .catch(() => null)
    .then((panes) => {
      panesCache = { at: Date.now(), panes };
      return panes;
    })
    .finally(() => {
      panesInFlight = null;
    });
  return panesInFlight;
}

/** `443`: the last pane list `latestPanes` read (null before the first read, or herdr unavailable). */
export function cachedPanes(): HerdrPane[] | null {
  return panesCache?.panes ?? null;
}
const transcripts: TranscriptCache = new Map();
let snapshot: ManagersSnapshot | null = null;
let lastSent = "";
let inFlight: Promise<ManagersSnapshot> | null = null;
let live: ManagersLiveUpdates | null = null;
let openRoot: () => string | null = () => null;
/**
 * `436` A2: the early re-read after an older view of a transcript, and the one open-question memory per manager
 * session that the badge (`snapshotManagers`), the page and a pick share. Memory only: gone when the app quits.
 */
const rereads = olderViewRereads({
  reread: (key) =>
    rereadManager(key, { transcripts, inFlight: () => inFlight, refresh: refreshManagers, notify: notifyActivity }),
});
const questions = createQuestionMemory({ onView: (key, older) => rereads.report(key, older) });
/**
 * `441`: the transcript chain reader for the user's messages a manager absorbed mid-turn (display rows on the page),
 * reused while a session's file is unchanged, and the watcher that reloads an open page when one is absorbed: herdr's
 * status stays `working` then, so no event or rail push says so.
 */
const readChain = cachedChainReader(readTranscriptEntries, storedTranscriptStamp);
const absorbed = absorbedWatcher(readChain);
/** `442`: a host worker's chain, with the queued prompts whose author is not proven (shown unattributed, never as the user's). */
const readWorkerChain = cachedChainReader(readTranscriptEntries, storedTranscriptStamp, { unclear: true });

/** `454`: the same unclear chain reader for an other session's chat (its messages read mid-turn). */
export function unclearChainReader(): typeof readWorkerChain {
  return readWorkerChain;
}

/**
 * After each refresh: the working managers whose newest absorbed message changed get a `managers:activity` push, so
 * an open page reloads (at the event or the 15 s backstop poll). Reads only working managers with a known session;
 * never throws.
 */
async function notifyAbsorbed(next: ManagersSnapshot): Promise<void> {
  const targets = next.avatars.flatMap((a) => {
    const sessionId = transcripts.get(a.key)?.sessionId;
    return a.state === "working" && sessionId ? [{ key: a.key, sessionId, dirs: [a.projectRoot] }] : [];
  });
  const keys = await absorbed.check(targets).catch(() => []);
  if (keys.length > 0) notifyActivity(keys);
}

function seenFile(): string {
  return path.join(app.getPath("userData"), "managers-seen.json");
}

/** `448`: called with each snapshot a herdr read produced (the notification decision); never the seen-mark's copy. */
const refreshListeners = new Set<(next: ManagersSnapshot) => void>();

/** `448`: runs `cb` after every refresh with its snapshot. Returns the unsubscribe. */
export function onManagersRefreshed(cb: (next: ManagersSnapshot) => void): () => void {
  refreshListeners.add(cb);
  return () => refreshListeners.delete(cb);
}

function publish(next: ManagersSnapshot): void {
  snapshot = next;
  const text = JSON.stringify(next);
  if (text === lastSent) return;
  lastSent = text;
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.webContents.isDestroyed()) win.webContents.send(IPC_EVENTS.managersChanged, next);
  }
}

/** One poll; concurrent callers share the one in flight. */
export function refreshManagers(): Promise<ManagersSnapshot> {
  if (inFlight) return inFlight;
  inFlight = snapshotManagers({
    herdr,
    openProjectRoot: openRoot(),
    readMessages: readStoredMessages,
    seen: readSeen(seenFile()),
    transcripts,
    questions,
    workersOf: liveWorkersOf,
  })
    .then((next) => {
      publish(next);
      void notifyAbsorbed(next);
      for (const cb of refreshListeners) {
        try {
          cb(next);
        } catch (e) {
          console.error("[managers-rail] refresh listener failed:", e);
        }
      }
      return next;
    })
    .finally(() => {
      inFlight = null;
    });
  return inFlight;
}

/** `363`: names the managers whose open page should reload (an event, or the gap refresh after a reconnect). */
function notifyActivity(keys: string[]): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.webContents.isDestroyed()) win.webContents.send(IPC_EVENTS.managersActivity, keys);
  }
}

// ── 442: the manager page's worker tabs ────────────────────────────────────────────────────────────

/**
 * `442`: the workers each open manager page shows as tabs, by manager key, as of its last `managers:workers` read.
 * Their panes join the event subscription (`managerPanes`); an event for one only sends `managers:workerActivity`.
 * Memory only; a key leaves at `managers:unwatchWorkers` (the page closed).
 */
const watchedWorkers = new Map<string, WatchedWorker[]>();
const stamps = workerStampWatcher((w) => workerTranscriptStamp(w, storedTranscriptStamp));
let stampTimer: ReturnType<typeof setInterval> | null = null;
let stampCheck: Promise<void> | null = null;

function allWatched(): WatchedWorker[] {
  return [...watchedWorkers.values()].flat();
}

function managerAvatarPanes(): string[] {
  return snapshot?.avatars.map((a) => a.paneId) ?? [];
}

/** `442`: names the worker tabs that should reload (their header state and, when open, their conversation). */
function notifyWorkerActivity(workers: readonly WatchedWorker[]): void {
  if (workers.length === 0) return;
  const seen = new Set<string>();
  const activity: WorkerActivity[] = [];
  for (const w of workers) {
    const id = JSON.stringify([w.key, w.name]);
    if (seen.has(id)) continue;
    seen.add(id);
    activity.push({ key: w.key, worker: w.name });
  }
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.webContents.isDestroyed()) win.webContents.send(IPC_EVENTS.managersWorkerActivity, activity);
  }
}

/**
 * `442`: while any worker tab is shown, every WORKER_STAMP_POLL_MS its transcript's stamp is checked (no transcript
 * read), so new messages reach an open tab while herdr's status stays `working` and no event comes.
 */
function syncWorkerStampPoll(): void {
  if (watchedWorkers.size === 0) return stopWorkerStampPoll();
  if (stampTimer) return;
  stampTimer = setInterval(() => {
    if (stampCheck) return;
    stampCheck = stamps
      .check(allWatched())
      .then(notifyWorkerActivity)
      .catch(() => undefined)
      .finally(() => {
        stampCheck = null;
      });
  }, WORKER_STAMP_POLL_MS);
}

function stopWorkerStampPoll(): void {
  if (stampTimer) clearInterval(stampTimer);
  stampTimer = null;
}

/**
 * `442` `managers:workers`: the manager page header's worker tabs, read fresh, and from now on watched for that key
 * (the event subscription follows their panes at once).
 */
export async function managerWorkers(key: unknown): Promise<ManagerWorkersResult> {
  const { result, watched } = await loadManagerWorkers(key, herdr);
  if (result.ok) watchedWorkers.set(result.key, watched);
  else if (typeof key === "string") watchedWorkers.delete(key);
  syncWorkerStampPoll();
  live?.resync();
  return result;
}

/** `442` `managers:unwatchWorkers`: the manager page for `key` closed; its workers' panes leave the subscription. */
export function unwatchManagerWorkers(key: unknown): void {
  if (typeof key !== "string" || !watchedWorkers.delete(key)) return;
  syncWorkerStampPoll();
  live?.resync();
}

/**
 * `442` `managers:workerConversation`: one ongoing worker's conversation, read fresh (core decides the
 * worker from the key and name against the recorded state). Only the open tab calls this.
 */
export function workerConversation(key: unknown, worker: unknown): Promise<WorkerConversationResult> {
  return loadWorkerConversation(key, worker, {
    herdr,
    readMessages: readStoredMessages,
    readEntries: readMessagesFromEntries,
    readChain: readWorkerChain,
  });
}

/** `442` `managers:focusWorker`: "Open in herdr" on a worker tab (focus only). */
export function focusWorkerPane(key: unknown, worker: unknown): Promise<ManagerFocusResult> {
  return focusWorker(key, worker, herdr);
}

/**
 * Starts the app-wide driver: herdr's agent-status events for the shown managers' panes, the backstop poll and
 * the reconnects. `getOpenRoot` answers the open project (or null) at each refresh.
 */
export function startManagersPoller(getOpenRoot: () => string | null): void {
  openRoot = getOpenRoot;
  if (live) return;
  live = managersLiveUpdates({
    connect: (handlers) => nodeHerdrEvents({}, handlers),
    refresh: (paneIds) => {
      if (!paneIds) {
        // The backstop poll: the shown worker tabs reload too, so a pane that went away without an event shows it.
        notifyWorkerActivity(allWatched());
        return refreshManagers();
      }
      // `442`: a worker's event only reloads its open tab; it never re-reads a manager's transcript.
      const split = splitEventPanes(paneIds, managerAvatarPanes(), (id) => allWatched().filter((w) => w.pane === id));
      notifyWorkerActivity(split.workers);
      if (split.managers.length === 0) return Promise.resolve();
      return refreshPanes(split.managers, {
        current: () => snapshot,
        transcripts,
        inFlight: () => inFlight,
        refresh: refreshManagers,
        notify: notifyActivity,
      });
    },
    managerPanes: () => [...managerAvatarPanes(), ...allWatched().flatMap((w) => (w.pane ? [w.pane] : []))],
  });
  live.start();
}

export function stopManagersPoller(): void {
  live?.stop();
  stopWorkerStampPoll();
  rereads.stop();
  live = null;
}

/** The cached snapshot, or the first poll's when none ran yet. */
export async function managersSnapshot(): Promise<ManagersSnapshot> {
  return snapshot ?? (await refreshManagers());
}

/**
 * `managers:copyStartLine`: only for a key the cached "Not running" group lists (never a path the renderer
 * made up). Computes the line at click time and writes it to the clipboard here; returns what was copied.
 */
export async function copyManagerStartLine(key: unknown): Promise<ManagerStartLine> {
  const current = await managersSnapshot();
  const closed = typeof key === "string" ? current.notRunning.find((m) => m.key === key) : undefined;
  if (!closed) return { ok: false, reason: "error", message: "That manager is not in the Not running list any more." };
  const result = startLine(closed.projectRoot, closed.slug);
  if (result.ok) clipboard.writeText(result.line);
  else if (result.reason === "live") void refreshManagers().catch(() => undefined);
  return result;
}

/**
 * `managers:markSeen`: the user opened this manager (clicked its avatar). Records its newest message as seen
 * in userData and clears the dot at once; returns the updated snapshot (also pushed). Unknown keys change nothing.
 */
export async function markManagerSeen(key: unknown): Promise<ManagersSnapshot> {
  const current = await managersSnapshot();
  const avatar = typeof key === "string" ? current.avatars.find((a) => a.key === key) : undefined;
  if (!avatar) return current;
  markSeen(seenFile(), avatar.key, new Date(), transcripts.get(avatar.key)?.facts.lastMessageId ?? null);
  const next = {
    ...current,
    avatars: current.avatars.map((a) => (a.key === avatar.key ? { ...a, unread: false } : a)),
  };
  publish(next);
  return next;
}

/**
 * `268` `managers:page`: one manager's page, read fresh (herdr's panes, the transcript, a blocked manager's
 * screen). Any project's manager, not only the open project's; an unknown key answers `unknown`.
 */
export function managerPage(key: unknown): Promise<ManagerPageResult> {
  return loadManagerPage(key, { herdr, readMessages: readStoredMessages, questions, readChain });
}

/**
 * `268` `managers:reply`: types the text into the manager's pane verbatim while it waits or works (`414`; decided
 * in core from herdr's state at send time). A sent reply triggers a poll so the rail's badge catches up.
 */
export async function replyToManagerPane(key: unknown, text: unknown): Promise<ManagerReplyResult> {
  const result = await replyToManager(key, text, herdr);
  if (result.ok) {
    if (typeof key === "string") transcripts.delete(key);
    void refreshManagers().catch(() => undefined);
  }
  return result;
}

/**
 * `414` `managers:pick`: types the pinned question's option into the manager's pane, only while it waits and only
 * while that question is still the open one (decided in core from a fresh pane lookup and transcript read). A sent
 * pick triggers a poll like a reply.
 */
export async function pickManagerOptionPane(
  key: unknown,
  questionId: unknown,
  number: unknown
): Promise<ManagerPickResult> {
  const result = await pickManagerOption(key, questionId, number, {
    herdr,
    readMessages: readStoredMessages,
    questions,
  });
  if (result.ok) {
    if (typeof key === "string") transcripts.delete(key);
    void refreshManagers().catch(() => undefined);
  }
  return result;
}

/** `268` `managers:focus`: "Open in herdr" (`herdr agent focus` on the manager's pane). */
export function focusManagerPane(key: unknown): Promise<ManagerFocusResult> {
  return focusManager(key, herdr);
}

/**
 * `270` `managers:completions`: the reply box's lists for the manager's own project, resolved from the key (never
 * a renderer path), with the bundled agents folder the /agents page uses.
 */
export function managerCompletions(key: unknown): Promise<ManagerCompletionsResult> {
  return loadManagerCompletions(key, { bundledAgentsDir: bundledAgentsDir(), herdr });
}

/**
 * `269` `managers:answer`: presses a recognised menu's button in the manager's pane. Core re-reads the screen
 * and refuses when it differs from `seenScreen` (what the page showed). A pressed button drops that key's
 * transcript cache and triggers a poll, so the badge catches up. No approval record is written here.
 */
export async function answerManagerMenuPane(
  key: unknown,
  button: unknown,
  seenScreen: unknown
): Promise<ManagerAnswerResult> {
  const result = await answerManagerMenu(key, button, seenScreen, { herdr, readMessages: readStoredMessages });
  if (result.ok) {
    if (typeof key === "string") transcripts.delete(key);
    void refreshManagers().catch(() => undefined);
  }
  return result;
}

/**
 * `269` `managers:openReview`: opens the latest review file of the task the manager's pending approval question
 * names, with the OS's default app. The path is re-derived in core from the key; the renderer never passes one.
 * The OS gets an app-owned copy under userData, read through the checked descriptor (cold review C2b), never
 * the worker-writable file itself.
 */
export async function openManagerReviewFile(key: unknown): Promise<ManagerOpenReviewResult> {
  return openManagerReview(
    key,
    { herdr, readMessages: readStoredMessages },
    { copyRoot: path.join(app.getPath("userData"), "review-copies"), openPath: (file) => shell.openPath(file) }
  );
}
