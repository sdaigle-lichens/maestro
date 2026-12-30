// `443`: the main-process half of a chat view's Log tab and of the sidebar's "Other sessions" section.
//
// One log tail per window: `sessionLog:open` replaces the window's tail, `sessionLog:close` and a destroyed window
// stop it. Each open gets a token the events carry, so a renderer drops events of a tail it already replaced. The
// folder comes from src/core/live-sessions.ts, from the recorded state: no channel takes a path.

import type { WebContents } from "electron";

import type {
  OtherSession,
  OtherSessionConversationResult,
  OtherSessionsSnapshot,
  SessionLogOpenResult,
  SessionLogRef,
} from "../core/contracts.js";
import {
  checkSessionLogRef,
  listOtherSessions,
  loadOtherConversation,
  locateOtherSessionLog,
  locateSessionLog,
} from "../core/live-sessions.js";
import { readStoredMessages } from "../core/index.js";
import { tailSessionLogFile } from "../core/session-log.js";
import { linkedWorktrees } from "../core/worktree-list.js";
import { IPC_EVENTS } from "../shared/ipc.js";
import { cachedPanes, latestPanes, managersSnapshot } from "./managers-rail.js";

/** How long one main checkout's linked-worktree list (a `git worktree list` call) is reused. */
const WORKTREES_TTL_MS = 30_000;
const worktreeCache = new Map<string, { at: number; paths: string[] }>();

function worktreesOf(mainRoot: string): string[] {
  const hit = worktreeCache.get(mainRoot);
  if (hit && Date.now() - hit.at < WORKTREES_TTL_MS) return hit.paths;
  let paths: string[] = [];
  try {
    paths = linkedWorktrees(mainRoot).map((w) => w.path);
  } catch {
    paths = [];
  }
  worktreeCache.set(mainRoot, { at: Date.now(), paths });
  return paths;
}

/** The other live sessions now, from fresh panes and the rail's avatars. */
async function computeOtherSessions(
  roots: string[]
): Promise<{ herdr: "ok" | "unavailable"; sessions: OtherSession[] }> {
  const [panes, snapshot] = await Promise.all([latestPanes(), managersSnapshot().catch(() => null)]);
  const avatars = (snapshot?.avatars ?? []).map((a) => ({ key: a.key, paneId: a.paneId }));
  return {
    herdr: panes ? "ok" : "unavailable",
    sessions: listOtherSessions({ roots, panes, avatars, worktreesOf }),
  };
}

/** `443` `sessions:other`. */
export async function otherSessions(roots: string[]): Promise<OtherSessionsSnapshot> {
  try {
    return await computeOtherSessions(roots);
  } catch {
    return { herdr: "unavailable", sessions: [] };
  }
}

/** `443` `sessions:otherConversation`: `id` must be in the list computed now. */
export async function otherSessionConversation(roots: string[], id: unknown): Promise<OtherSessionConversationResult> {
  const { sessions } = await otherSessions(roots);
  return loadOtherConversation(id, sessions, await latestPanes(), readStoredMessages);
}

let nextToken = 1;
const tails = new Map<number, { token: number; stop: () => void }>();
/** Windows whose `destroyed` listener is registered. */
const watched = new Set<number>();

function stopFor(webContentsId: number): void {
  tails.get(webContentsId)?.stop();
  tails.delete(webContentsId);
}

/** Reads a renderer-sent ref; anything else is null. */
function parseRef(raw: unknown): SessionLogRef | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (r.kind === "manager" && typeof r.key === "string") return { kind: "manager", key: r.key };
  if (r.kind === "worker" && typeof r.key === "string" && typeof r.worker === "string")
    return { kind: "worker", key: r.key, worker: r.worker };
  if (r.kind === "other" && typeof r.id === "string") return { kind: "other", id: r.id };
  return null;
}

/**
 * `443` `sessionLog:open`: check the ref against the recorded state, then start this window's one tail (replacing
 * any). An other session is checked against the list computed now and its folder is fixed for this open.
 */
export async function openSessionLog(wc: WebContents, raw: unknown, roots: string[]): Promise<SessionLogOpenResult> {
  const ref = parseRef(raw);
  if (!ref) return { ok: false, reason: "unknown", message: "That session is not known." };
  let locate: () => ReturnType<typeof locateOtherSessionLog>;
  if (ref.kind === "other") {
    const { sessions } = await otherSessions(roots);
    const session = sessions.find((s) => s.id === ref.id);
    if (!session) return { ok: false, reason: "unknown", message: "That session is not live any more." };
    locate = () => locateOtherSessionLog(session);
  } else {
    const checked = checkSessionLogRef(ref, await latestPanes());
    if (!checked.ok) return checked;
    locate = () => {
      // Re-resolved on each relocate from the last pane list, refreshed in the background.
      void latestPanes();
      return locateSessionLog(ref, { panes: cachedPanes() });
    };
  }
  if (wc.isDestroyed()) return { ok: false, reason: "unknown", message: "The window is closed." };
  stopFor(wc.id);
  const token = nextToken++;
  const send = (channel: string, payload: unknown): void => {
    if (!wc.isDestroyed() && tails.get(wc.id)?.token === token) wc.send(channel, payload);
  };
  const entry = { token, stop: () => undefined as void };
  tails.set(wc.id, entry);
  entry.stop = tailSessionLogFile(locate, {
    init: (entries, truncated) => send(IPC_EVENTS.sessionLogInit, { token, entries, truncated }),
    entries: (entries) => send(IPC_EVENTS.sessionLogEntries, { token, entries }),
    gone: (reason) => send(IPC_EVENTS.sessionLogGone, { token, reason }),
  });
  if (!watched.has(wc.id)) {
    watched.add(wc.id);
    const id = wc.id;
    wc.once("destroyed", () => {
      watched.delete(id);
      stopFor(id);
    });
  }
  return { ok: true, token };
}

/** `443` `sessionLog:close`: stop this window's tail when `token` is its current one (any token when omitted). */
export function closeSessionLog(wc: WebContents, token: unknown): void {
  const cur = tails.get(wc.id);
  if (!cur) return;
  if (typeof token === "number" && token !== cur.token) return;
  stopFor(wc.id);
}

/** Stops every tail (app quit). */
export function disposeSessionLogs(): void {
  for (const id of [...tails.keys()]) stopFor(id);
}
