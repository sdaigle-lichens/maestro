// `443`: which session folder a chat view's Log tab reads, and the live sessions the sidebar lists under "Other
// sessions". Framework-free and read only; main (src/main/session-logs.ts) supplies herdr's panes, the manager
// rail's avatars, the worktree lister and the transcript reader.
//
// No path comes from the renderer: a ref names a manager key, a worker name recorded for it, or the id of an entry
// in a freshly computed other-sessions list, and the folder is resolved here from the recorded state.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { isSessionLive } from "./claims.js";
import type {
  OtherSession,
  OtherSessionConversationResult,
  SessionLogRef,
  WorkerConversationEntry,
} from "./contracts.js";
import type { HerdrPane } from "./herdr-client.js";
import {
  conversationEntries,
  livePaneOf,
  MANAGER_PAGE_MAX_ENTRIES,
  resolveManagerTarget,
  transcriptSession,
  type ManagerTarget,
} from "./manager-page.js";
import { gitRootOf, managerColor, readManagerTranscript, stateOf, type ReadMessages } from "./managers.js";
import { dedupeProjectRoots, sessionDirRoot, type SessionLogLocation } from "./session-log.js";
import { storedName } from "./session-name.js";
import { isSessionEnded, isValidSessionId, listSessionIds, sessionPathsFor } from "./session-paths.js";
import { resolveSessionTitle } from "./session-title.js";
import {
  checkWorkerLivePane,
  keptTranscriptSession,
  noReadableConversation,
  ongoingWorkers,
  resolveWorkerTarget,
  workerConversationEntries,
  type OngoingWorker,
} from "./worker-conversation.js";
import { mainCheckoutRoot, worktreePathFor } from "./worktree.js";

// ── where a session's log is ─────────────────────────────────────────────────────────────────────

const claudeDirOf = (root: string): string => path.join(root, ".claude");

function isDir(p: string): boolean {
  try {
    return fs.lstatSync(p).isDirectory();
  } catch {
    return false;
  }
}

/**
 * Session `sessionId`'s folder under the first of `roots` (each a checkout root) that has one, following a main
 * checkout's worktree pointer. The checkout the folder is in must be one of `roots` or a checkout of the same main
 * checkout, so a pointer naming a folder elsewhere is not followed. Null when none.
 */
export function sessionLogLocation(roots: ReadonlyArray<string | null>, sessionId: string): SessionLogLocation | null {
  if (!isValidSessionId(sessionId)) return null;
  const candidates = [...new Set(roots.filter((r): r is string => !!r && path.isAbsolute(r)))];
  for (const root of candidates) {
    const paths = sessionPathsFor(claudeDirOf(root), sessionId);
    if (!paths || !isDir(paths.dir)) continue;
    const at = sessionDirRoot(paths.dir);
    if (at !== root && !candidates.includes(at) && mainCheckoutRoot(at) !== mainCheckoutRoot(root)) continue;
    return { sessionId, root: at, dir: paths.dir };
  }
  return null;
}

/** The newest session folder (by its log's mtime) under `root`'s own `.claude`, or null. */
function newestSessionIn(root: string): string | null {
  let best: { id: string; mtimeMs: number } | null = null;
  for (const id of listSessionIds(claudeDirOf(root))) {
    try {
      const { mtimeMs } = fs.lstatSync(path.join(claudeDirOf(root), "maestro_sessions", id, "log.jsonl"));
      if (!best || mtimeMs > best.mtimeMs) best = { id, mtimeMs };
    } catch {
      // No log yet: not a candidate.
    }
  }
  return best?.id ?? null;
}

/** A worker's task worktree, or null when its record names no task. */
function workerWorktree(manager: ManagerTarget, ongoing: OngoingWorker): string | null {
  const task = ongoing.worker.task;
  return typeof task === "string" && task ? worktreePathFor(manager.projectRoot, path.basename(task)) : null;
}

/** What locating a ref needs: herdr's panes now (null: unavailable) and the home folder of the kept transcripts. */
export interface LocateContext {
  panes: HerdrPane[] | null;
  home?: string;
}

function locateManager(target: ManagerTarget, panes: HerdrPane[] | null): SessionLogLocation | null {
  const pane = livePaneOf(target, panes);
  const sessionId = transcriptSession(target, pane);
  if (!sessionId) return null;
  return sessionLogLocation([pane ? gitRootOf(pane.cwd) : null, target.projectRoot], sessionId);
}

function locateWorker(
  manager: ManagerTarget,
  ongoing: OngoingWorker,
  panes: HerdrPane[] | null,
  home: string
): SessionLogLocation | null {
  const worktree = workerWorktree(manager, ongoing);
  if (ongoing.worker.runtime === "docker") {
    // A Docker worker's session folder is in its task worktree; its id is its newest kept transcript's.
    if (!worktree) return null;
    const kept = keptTranscriptSession(home, manager.projectRoot, ongoing.worker.name);
    const fromKept = kept ? sessionLogLocation([worktree], kept) : null;
    if (fromKept) return fromKept;
    const newest = newestSessionIn(worktree);
    return newest ? sessionLogLocation([worktree], newest) : null;
  }
  const check = checkWorkerLivePane({ kind: "worker", manager, ongoing }, panes, true);
  if (!check.ok || !check.pane.sessionId) return null;
  return sessionLogLocation([gitRootOf(check.pane.cwd), worktree, manager.projectRoot], check.pane.sessionId);
}

/**
 * `443`: check a manager or worker ref against the recorded state now. `other` refs are checked against the
 * other-sessions list by the caller. Reads only; never throws.
 */
export function checkSessionLogRef(
  ref: Exclude<SessionLogRef, { kind: "other" }>,
  panes: HerdrPane[] | null
): { ok: true } | { ok: false; reason: "unknown" | "finished"; message: string } {
  if (ref.kind === "manager") {
    return resolveManagerTarget(ref.key, panes)
      ? { ok: true }
      : { ok: false, reason: "unknown", message: `No manager is known by "${String(ref.key)}".` };
  }
  const found = resolveWorkerTarget(ref.key, ref.worker, panes);
  return found.ok ? { ok: true } : found;
}

/**
 * `443`: where the log of a manager or worker ref is now, re-resolved from the recorded state on each call (a
 * manager's `/clear` moves it to the new session). Null when the ref names nothing now or its session is not
 * found. Never throws.
 */
export function locateSessionLog(
  ref: Exclude<SessionLogRef, { kind: "other" }>,
  ctx: LocateContext
): SessionLogLocation | null {
  try {
    if (ref.kind === "manager") {
      const target = resolveManagerTarget(ref.key, ctx.panes);
      return target ? locateManager(target, ctx.panes) : null;
    }
    const found = resolveWorkerTarget(ref.key, ref.worker, ctx.panes);
    if (!found.ok) return null;
    return locateWorker(found.target.manager, found.target.ongoing, ctx.panes, ctx.home ?? os.homedir());
  } catch {
    return null;
  }
}

/** `443`: an other session's log folder (its worktree first, then its main checkout). */
export function locateOtherSessionLog(session: OtherSession): SessionLogLocation | null {
  return sessionLogLocation([session.worktree, session.projectRoot], session.sessionId);
}

// ── the other live sessions ──────────────────────────────────────────────────────────────────────

export interface OtherSessionsContext {
  /** The open project and the recent ones (`composeAllowedRoots`). */
  roots: string[];
  panes: HerdrPane[] | null;
  /** The rail's managers: their panes and keys (each manager's ongoing workers are shown in its chat). */
  avatars: ReadonlyArray<{ key: string; paneId: string }>;
  /** A main checkout's linked worktrees (main caches the git call). */
  worktreesOf: (mainRoot: string) => string[];
  home?: string;
  now?: number;
}

/** The sessions and panes the rail already shows: its managers, and the ongoing workers of each. */
function shownElsewhere(ctx: OtherSessionsContext): { sessions: Set<string>; panes: Set<string> } {
  const sessions = new Set<string>();
  const panes = new Set<string>();
  const home = ctx.home ?? os.homedir();
  for (const avatar of ctx.avatars) {
    if (avatar.paneId) panes.add(avatar.paneId);
    let target: ManagerTarget | null = null;
    try {
      target = resolveManagerTarget(avatar.key, ctx.panes);
    } catch {
      target = null;
    }
    if (!target) continue;
    const own = transcriptSession(target, livePaneOf(target, ctx.panes));
    if (own) sessions.add(own);
    for (const w of ongoingWorkers(target, ctx.panes)) {
      if (w.pane) panes.add(w.pane);
      const live = w.pane ? ctx.panes?.find((p) => p.paneId === w.pane) : undefined;
      if (live?.sessionId) sessions.add(live.sessionId);
      if (w.worker.runtime === "docker") {
        const kept = keptTranscriptSession(home, target.projectRoot, w.worker.name);
        if (kept) sessions.add(kept);
      }
    }
  }
  return { sessions, panes };
}

function sessionName(root: string, main: string, sessionId: string, pane: HerdrPane | null): string {
  return (
    storedName(claudeDirOf(root), sessionId) ??
    (root !== main ? storedName(claudeDirOf(main), sessionId) : null) ??
    (pane?.title || null) ??
    resolveSessionTitle(root, sessionId) ??
    sessionId.slice(0, 8)
  );
}

/**
 * `443`: the live Claude sessions of the open and recent projects and their linked worktrees that the rail does not
 * show: a herdr pane carrying a session id in one of those checkouts, or a session folder whose session is live
 * (`isSessionLive`: a fresh heartbeat). Without herdr, heartbeats only. Excluded: the rail's managers and the
 * ongoing workers of each (a worker whose manager is not on the rail is listed), and every session a final
 * SessionEnd marked ended (a resumed one is listed again: its start removes the mark). One entry per session id.
 * Never throws.
 */
export function listOtherSessions(ctx: OtherSessionsContext): OtherSession[] {
  const now = ctx.now ?? Date.now();
  const shown = shownElsewhere(ctx);
  const mains = dedupeProjectRoots(ctx.roots.map((r) => mainCheckoutRoot(r)));
  const mainSet = new Set(mains);
  const paneBySession = new Map<string, HerdrPane>();
  const paneRoots = new Map<string, string[]>();
  for (const pane of ctx.panes ?? []) {
    if (!pane.sessionId || shown.panes.has(pane.paneId)) continue;
    const git = gitRootOf(pane.cwd);
    const main = git ? mainCheckoutRoot(git) : null;
    if (!git || !main || !mainSet.has(main)) continue;
    paneBySession.set(pane.sessionId, pane);
    paneRoots.set(main, [...(paneRoots.get(main) ?? []), git]);
  }

  const found = new Map<string, OtherSession>();
  const add = (main: string, root: string, sessionId: string, pane: HerdrPane | null): void => {
    found.set(sessionId, {
      id: sessionId,
      sessionId,
      name: sessionName(root, main, sessionId, pane),
      projectRoot: main,
      projectName: path.basename(main),
      worktree: root !== main ? root : null,
      paneId: pane?.paneId ?? null,
      state: pane ? stateOf(pane.agentStatus) : "live",
      // `448`: the managers' colour function over the session id, so the entry keeps its colour across restarts.
      color: managerColor(sessionId),
    });
  };

  for (const main of mains) {
    let worktrees: string[] = [];
    try {
      worktrees = ctx.worktreesOf(main);
    } catch {
      worktrees = [];
    }
    for (const root of [...new Set([main, ...worktrees, ...(paneRoots.get(main) ?? [])])]) {
      const claudeDir = claudeDirOf(root);
      for (const id of listSessionIds(claudeDir)) {
        if (found.has(id) || shown.sessions.has(id)) continue;
        const paths = sessionPathsFor(claudeDir, id);
        if (!paths || isSessionEnded(paths.dir)) continue;
        const pane = paneBySession.get(id) ?? null;
        if (!pane && !isSessionLive(claudeDir, id, now)) continue;
        add(main, sessionDirRoot(paths.dir), id, pane);
      }
    }
  }
  // A live pane whose session has no folder (yet) in any of those checkouts.
  for (const [sessionId, pane] of paneBySession) {
    if (found.has(sessionId) || shown.sessions.has(sessionId)) continue;
    const git = gitRootOf(pane.cwd);
    if (!git) continue;
    const main = mainCheckoutRoot(git);
    const ended = [git, main].some((root) => {
      const paths = sessionPathsFor(claudeDirOf(root), sessionId);
      return !!paths && isSessionEnded(paths.dir);
    });
    if (!ended) add(main, git, sessionId, pane);
  }
  return [...found.values()].sort(
    (a, b) => a.projectName.localeCompare(b.projectName) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id)
  );
}

/**
 * `443` `sessions:otherConversation`: an other session's chat, read only, from its transcript (its pane's folder,
 * its worktree, then its main checkout). `unknown` when `id` is not in `sessions` (the list just computed).
 */
export async function loadOtherConversation(
  id: unknown,
  sessions: readonly OtherSession[],
  panes: HerdrPane[] | null,
  readMessages: ReadMessages
): Promise<OtherSessionConversationResult> {
  const session = typeof id === "string" ? sessions.find((s) => s.id === id) : undefined;
  if (!session) return { ok: false, reason: "unknown", message: "That session is not live any more." };
  const pane = session.paneId ? (panes?.find((p) => p.paneId === session.paneId) ?? null) : null;
  const messages = await readManagerTranscript(readMessages, session.sessionId, [
    pane?.cwd ?? "",
    session.worktree ?? "",
    session.projectRoot,
  ]);
  const all: WorkerConversationEntry[] = workerConversationEntries(conversationEntries(messages));
  const readable = messages.length > 0;
  return {
    ok: true,
    conversation: {
      session,
      readable,
      unreadableReason: readable ? null : noReadableConversation("its transcript could not be found or read"),
      entries: all.slice(-MANAGER_PAGE_MAX_ENTRIES),
      omittedEntries: Math.max(0, all.length - MANAGER_PAGE_MAX_ENTRIES),
    },
  };
}
