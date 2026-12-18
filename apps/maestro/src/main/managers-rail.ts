// `267`: the managers rail's main-process half. One poll for the whole app (not per window): herdr's pane
// list every POLL_MS, the snapshot cached here so it survives a project switch (like the worktree log
// tabs, it is not following the open project; only its "Not running" group is), the transcript cache that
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
  ManagerReplyResult,
  ManagerStartLine,
  ManagersSnapshot,
} from "../core/contracts.js";
import { nodeHerdr } from "../core/herdr-client.js";
import { readStoredMessages } from "../core/index.js";
import { loadManagerCompletions } from "../core/manager-completions.js";
import {
  answerManagerMenu,
  focusManager,
  loadManagerPage,
  openManagerReview,
  replyToManager,
} from "../core/manager-page.js";
import { markSeen, readSeen, snapshotManagers, startLine, type TranscriptCache } from "../core/managers.js";
import { IPC_EVENTS } from "../shared/ipc.js";
import { bundledAgentsDir } from "./bundled-assets.js";

/** How often herdr's pane list is read while the app is open (`267` q002). */
export const MANAGERS_POLL_MS = 5000;

const herdr = nodeHerdr();
const transcripts: TranscriptCache = new Map();
let snapshot: ManagersSnapshot | null = null;
let lastSent = "";
let inFlight: Promise<ManagersSnapshot> | null = null;
let timer: ReturnType<typeof setInterval> | null = null;
let openRoot: () => string | null = () => null;

function seenFile(): string {
  return path.join(app.getPath("userData"), "managers-seen.json");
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
  })
    .then((next) => {
      publish(next);
      return next;
    })
    .finally(() => {
      inFlight = null;
    });
  return inFlight;
}

/** Starts the app-wide poll. `getOpenRoot` answers the open project (or null) at each poll. */
export function startManagersPoller(getOpenRoot: () => string | null): void {
  openRoot = getOpenRoot;
  if (timer) return;
  void refreshManagers().catch(() => undefined);
  timer = setInterval(() => void refreshManagers().catch(() => undefined), MANAGERS_POLL_MS);
}

export function stopManagersPoller(): void {
  if (timer) clearInterval(timer);
  timer = null;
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
  return loadManagerPage(key, { herdr, readMessages: readStoredMessages });
}

/**
 * `268` `managers:reply`: types the text into the manager's pane verbatim, only while it waits (decided in
 * core from herdr's state at send time). A sent reply triggers a poll so the rail's badge catches up.
 */
export async function replyToManagerPane(key: unknown, text: unknown): Promise<ManagerReplyResult> {
  const result = await replyToManager(key, text, herdr);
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
  return loadManagerCompletions(key, { bundledAgentsDir: bundledAgentsDir() });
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
