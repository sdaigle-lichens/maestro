// `442`: the manager page's worker tabs. The ongoing workers of a manager (its epic's, or a lone-task
// manager's task scopes'), each worker's state from herdr, and one worker's conversation: a host worker's through its
// live herdr pane's session (the SDK reader, like the manager's), a Docker worker's from the transcript folder the
// launcher keeps for it on the host (read here with no link followed, a size cap and malformed lines skipped, then
// chained by the SDK). Decides which session a worker name resolves to and who wrote each row, so it is guarded
// (`guard-design`). Nothing here types into a pane: a `WorkerTarget` is never a `ManagerTarget`, and the pick and menu
// functions take only a manager key, which `resolveManagerTarget` never resolves to a worker. `454`: a worker's reply
// goes through session-reply.ts, on the pane checks made here (`checkWorkerLivePane`). `459`: a blocked worker's tab
// shows its permission prompt card (`sessionPromptView`); the answer is session-prompt.ts, by worker name, never here.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import type {
  ManagerConversationEntry,
  ManagerFocusResult,
  ManagerWorkerState,
  ManagerWorkerTab,
  ManagerWorkersResult,
  WorkerConversation,
  WorkerConversationEntry,
  WorkerConversationResult,
} from "./contracts.js";
import { readScreen, statusBlockReason } from "./checked-send.js";
import { openCheckedFile } from "./descriptor-check.js";
import { readEpicState, type EpicWorker } from "./epics.js";
import {
  absorbedRows,
  chainCollector,
  readAbsorbedChain,
  type ReadTranscriptChain,
  type TranscriptChain,
} from "./manager-absorbed.js";
import type { HerdrPane, HerdrPort } from "./herdr-client.js";
import { DOCKER_PANE_KEYS_CHECKED, sessionPromptView } from "./manager-menu.js";
import {
  MANAGER_PAGE_MAX_ENTRIES,
  conversationEntries,
  livePaneOf,
  resolveManagerTarget,
  transcriptSession,
  type ManagerTarget,
} from "./manager-page.js";
import {
  gitRootOf,
  loneTaskTitle,
  readManagerTranscript,
  stateOf,
  textOf,
  type ManagerMessage,
  type ReadMessages,
} from "./managers.js";
import { WorktreeLinkRefusal, inFolder } from "./no-follow-fs.js";
import { otherWorkerOnPane } from "./worker-delivery.js";
import { WORKER_TRANSCRIPTS_REL, latestTranscriptSession, workerTranscriptDir } from "./worker-runtime.js";
import { recordedCommandOf } from "./reply-pending.js";
import { mainCheckoutRoot } from "./worktree.js";

/** The most of a Docker worker's transcript file read: its newest bytes, the older part left out (`truncated`). */
export const WORKER_TRANSCRIPT_MAX_BYTES = 16 * 1024 * 1024;

/** One transcript entry as the SDK's store takes it. */
export type TranscriptEntryRecord = { type: string; [k: string]: unknown };

/** The SDK's chain over entries already read (`readMessagesFromEntries` in agent-sdk.ts). Never throws. */
export type ReadEntryMessages = (sessionId: string, entries: TranscriptEntryRecord[]) => Promise<ManagerMessage[]>;

export interface WorkerConversationOptions {
  herdr: HerdrPort;
  /** A host worker's transcript (`readStoredMessages`). */
  readMessages: ReadMessages;
  /** A Docker worker's kept transcript, chained (`readMessagesFromEntries`). */
  readEntries: ReadEntryMessages;
  /** The host user's home (the kept transcript folders' base); `os.homedir()` when omitted. */
  home?: string;
  /**
   * A host worker's raw transcript chain, with unclear queued prompts (`cachedChainReader(..., { unclear: true })`):
   * the messages it read mid-turn (`441`'s `absorbedRows`). Without it a host worker's tab has none.
   */
  readChain?: ReadTranscriptChain;
  /**
   * `459`: whether a Docker worker's prompt card may show buttons (the recorded host check of `herdr pane send-keys`);
   * `DOCKER_PANE_KEYS_CHECKED` when omitted. Tests only.
   */
  dockerKeys?: boolean;
}

// ── the ongoing workers ──────────────────────────────────────────────────────────────────────────

/** `442`: one ongoing worker of a manager: its record, the scope that records it, and its tab. */
export interface OngoingWorker {
  scope: string;
  worker: EpicWorker;
  /** The recorded pane id, trimmed, or null. */
  pane: string | null;
  tab: ManagerWorkerTab;
}

/** The manager's scopes whose workers are its own: the epic, or a lone-task manager's task scopes. */
function scopesOf(target: ManagerTarget): string[] {
  return target.kind === "epic" ? [target.slug] : target.scopes.map((s) => s.slug);
}

function safeWorkers(projectRoot: string, scope: string): EpicWorker[] {
  try {
    return readEpicState(projectRoot, scope)?.workers ?? [];
  } catch {
    return [];
  }
}

function livePaneById(panes: HerdrPane[] | null, pane: string | null): HerdrPane | null {
  return pane && panes ? (panes.find((p) => p.paneId === pane) ?? null) : null;
}

function tabOf(projectRoot: string, worker: EpicWorker, live: HerdrPane | null): ManagerWorkerTab {
  const task = typeof worker.task === "string" && worker.task ? path.basename(worker.task) : null;
  const state: ManagerWorkerState = live ? stateOf(live.agentStatus) : "not-running";
  return {
    name: worker.name,
    task,
    number: task ? (/^(\d+)-/.exec(task)?.[1] ?? null) : null,
    title: task ? loneTaskTitle(projectRoot, task, worker.name) : worker.name,
    runtime: worker.runtime === "docker" || worker.runtime === "host" ? worker.runtime : null,
    state,
  };
}

/**
 * `442`: the target's workers with no `finished_at`, in record order (one per name: the newest unfinished record),
 * each with its state from `panes` (null: herdr unavailable, every worker `not-running`). Reads only; never throws.
 */
export function ongoingWorkers(target: ManagerTarget, panes: HerdrPane[] | null): OngoingWorker[] {
  const byName = new Map<string, OngoingWorker>();
  for (const scope of scopesOf(target)) {
    for (const worker of safeWorkers(target.projectRoot, scope)) {
      if (worker.finished_at || typeof worker.name !== "string" || !worker.name) continue;
      const pane = worker.pane?.trim() || null;
      byName.set(worker.name, {
        scope,
        worker,
        pane,
        tab: tabOf(target.projectRoot, worker, livePaneById(panes, pane)),
      });
    }
  }
  return [...byName.values()];
}

/** `442`: whether the target records a finished worker of this name among its own scopes. */
function finishedWorker(target: ManagerTarget, name: string): boolean {
  return scopesOf(target).some((scope) =>
    safeWorkers(target.projectRoot, scope).some((w) => w.name === name && !!w.finished_at)
  );
}

async function panesOf(herdr: HerdrPort): Promise<HerdrPane[] | null> {
  try {
    return await herdr.listPanes();
  } catch {
    return null;
  }
}

/**
 * `managers:workers`: the header's worker tabs for a manager key, and the same workers as main watches them for live
 * updates, from one fresh pane list. `watched` is empty for an unknown key.
 */
export async function loadManagerWorkers(
  key: unknown,
  herdr: HerdrPort
): Promise<{ result: ManagerWorkersResult; watched: WatchedWorker[] }> {
  const panes = await panesOf(herdr);
  const target = resolveManagerTarget(key, panes);
  if (!target)
    return {
      result: { ok: false, reason: "unknown", message: `No manager is known by "${String(key)}".` },
      watched: [],
    };
  const ongoing = ongoingWorkers(target, panes);
  return {
    result: { ok: true, key: target.key, workers: ongoing.map((w) => w.tab) },
    watched: ongoing.map((w) => watchedWorker(target, w, panes)),
  };
}

// ── the worker target ─────────────────────────────────────────────────────────────────────────────

/**
 * `442`: an ongoing worker of the manager a key names, checked against the recorded state. No pick or approval
 * function takes it (they take a manager key and resolve it with `resolveManagerTarget`, which refuses a worker);
 * `459`: its permission prompt is answered by typed ref (session-prompt.ts).
 * `454`: the reply (session-reply.ts) resolves it again at send time and types only into the pane `workerReplyPane`
 * accepts.
 */
export interface WorkerTarget {
  kind: "worker";
  manager: ManagerTarget;
  ongoing: OngoingWorker;
}

/**
 * The worker `name` of the manager `key` names, or why not: `unknown` (no such manager, or no worker of that name
 * recorded for it), `finished` (recorded for it, finished). Reads only.
 */
export function resolveWorkerTarget(
  key: unknown,
  name: unknown,
  panes: HerdrPane[] | null
): { ok: true; target: WorkerTarget } | { ok: false; reason: "unknown" | "finished"; message: string } {
  const manager = resolveManagerTarget(key, panes);
  if (!manager) return { ok: false, reason: "unknown", message: `No manager is known by "${String(key)}".` };
  if (typeof name !== "string" || !name)
    return { ok: false, reason: "unknown", message: "No worker was named. Nothing was read." };
  const ongoing = ongoingWorkers(manager, panes).find((w) => w.worker.name === name);
  if (ongoing) return { ok: true, target: { kind: "worker", manager, ongoing } };
  return finishedWorker(manager, name)
    ? { ok: false, reason: "finished", message: `Worker "${name}" has finished, so its tab was closed.` }
    : { ok: false, reason: "unknown", message: `This manager records no worker "${name}".` };
}

// ── the pane checks ──────────────────────────────────────────────────────────────────────────────

/** Why a worker's pane may not be read or focused. */
export type WorkerPaneRefusal =
  "no-pane" | "pane-gone" | "manager-pane" | "other-checkout" | "shared-pane" | "no-session";

export const WORKER_PANE_REFUSALS: Record<WorkerPaneRefusal, string> = {
  "no-pane": "no herdr pane is recorded for this worker",
  "pane-gone": "its recorded herdr pane is not running",
  "manager-pane": "its recorded herdr pane is the manager's own pane",
  "other-checkout": "its herdr pane is in another checkout",
  "shared-pane": "its herdr pane is also recorded for another unfinished worker",
  "no-session": "its herdr pane has no Claude session",
};

/**
 * `442`: the worker's live pane, or the refusal. The pane is the recorded one, found again in `panes` by that id,
 * live, not the manager's own pane (q006: the manager's live pane by the rail's join, or a pane carrying the manager's
 * session, `livePaneOf`, `transcriptSession`), its folder in the same main checkout, and recorded for no other unfinished worker (`otherWorkerOnPane`, the
 * relay's rule). `needSession`: a host worker's pane must also carry a Claude session id.
 */
export function checkWorkerLivePane(
  target: WorkerTarget,
  panes: HerdrPane[] | null,
  needSession: boolean
): { ok: true; pane: HerdrPane } | { ok: false; reason: WorkerPaneRefusal } {
  const { manager, ongoing } = target;
  if (!ongoing.pane) return { ok: false, reason: "no-pane" };
  const live = livePaneById(panes, ongoing.pane);
  if (!live) return { ok: false, reason: "pane-gone" };
  const own = livePaneOf(manager, panes);
  const managerSession = transcriptSession(manager, own);
  if (own?.paneId === live.paneId || (live.sessionId !== null && live.sessionId === managerSession))
    return { ok: false, reason: "manager-pane" };
  const git = gitRootOf(live.cwd);
  if (!git || mainCheckoutRoot(git) !== manager.projectRoot) return { ok: false, reason: "other-checkout" };
  if (otherWorkerOnPane(manager.projectRoot, ongoing.scope, ongoing.worker.name, ongoing.pane))
    return { ok: false, reason: "shared-pane" };
  if (needSession && !live.sessionId) return { ok: false, reason: "no-session" };
  return { ok: true, pane: live };
}

// ── 454: the reply's pane rule ──────────────────────────────────────────────────────────────────

/**
 * `454`: the pane a reply to this worker may be typed into, from `panes` (a fresh, uncached list at send time), or
 * why not, as a phrase. The worker's runtime must be recorded; its pane must pass every check its tab uses
 * (`checkWorkerLivePane`: a host worker's pane must carry a Claude session); a Docker worker's pane that carries a
 * session id is refused (herdr lists a Docker worker's pane with none). The status rule and, for a Docker worker,
 * the container check are the send's (session-reply.ts).
 */
export function workerReplyPane(
  target: WorkerTarget,
  panes: HerdrPane[] | null
): { ok: true; pane: HerdrPane; docker: boolean } | { ok: false; why: string } {
  const runtime = target.ongoing.worker.runtime;
  if (runtime !== "docker" && runtime !== "host") return { ok: false, why: "its runtime is not recorded" };
  const docker = runtime === "docker";
  const check = checkWorkerLivePane(target, panes, !docker);
  if (!check.ok) return { ok: false, why: WORKER_PANE_REFUSALS[check.reason] };
  if (docker && check.pane.sessionId !== null)
    return { ok: false, why: "its herdr pane carries a Claude session, which a Docker worker's pane never does" };
  return { ok: true, pane: check.pane, docker };
}

// ── a Docker worker's kept transcript ────────────────────────────────────────────────────────────

/** What reading a kept transcript gave: the entries, or why there are none. */
export type KeptTranscript =
  | { ok: true; sessionId: string; entries: TranscriptEntryRecord[]; truncated: boolean }
  | { ok: false; reason: "no-folder" | "no-session" | "unsafe" | "unreadable" };

/** The regular files of an open folder, with mtime and size (`lstat`: a link is skipped). */
function regularFiles(at: (name: string) => string): Array<{ name: string; mtimeMs: number; size: number }> {
  const files: Array<{ name: string; mtimeMs: number; size: number }> = [];
  for (const d of fs.readdirSync(at("."), { withFileTypes: true })) {
    if (!d.isFile()) continue;
    const st = fs.lstatSync(at(d.name), { throwIfNoEntry: false });
    if (st?.isFile()) files.push({ name: d.name, mtimeMs: st.mtimeMs, size: st.size });
  }
  return files;
}

/** Up to `maxBytes` from the end of an open file, and whether the start was left out. */
function readTail(fd: number, size: number, maxBytes: number): { text: string; truncated: boolean } {
  const length = Math.min(size, maxBytes);
  const buf = Buffer.alloc(length);
  let read = 0;
  while (read < length) {
    const n = fs.readSync(fd, buf, read, length - read, size - length + read);
    if (n <= 0) break;
    read += n;
  }
  return { text: buf.subarray(0, read).toString("utf8"), truncated: size > maxBytes };
}

/**
 * `442`: the transcript entries of the newest session in a kept folder (`latestTranscriptSession`, the resume rule,
 * over regular files only), read as untrusted input: no link at the folder or the file (`inFolder`, then
 * `openCheckedFile`: `O_NOFOLLOW`, a regular file with one link), at most `maxBytes` from the end of the file (the
 * first, partial line of a cut read dropped), and every line that is not a JSON object with a string `type` skipped.
 * `root` is the base of the kept folders (a link above it is the host user's own). Never throws.
 */
export function readKeptTranscript(
  root: string,
  dir: string,
  maxBytes: number = WORKER_TRANSCRIPT_MAX_BYTES
): KeptTranscript {
  try {
    if (!fs.lstatSync(dir, { throwIfNoEntry: false })) return { ok: false, reason: "no-folder" };
    return inFolder(root, dir, (at, recheck): KeptTranscript => {
      const sessionId = latestTranscriptSession(regularFiles(at));
      if (!sessionId) return { ok: false, reason: "no-session" };
      const opened = openCheckedFile(at(`${sessionId}.jsonl`));
      if (!opened.ok) return { ok: false, reason: opened.refused === "open" ? "unreadable" : "unsafe" };
      let tail: { text: string; truncated: boolean };
      try {
        tail = readTail(opened.fd, opened.stat.size, maxBytes);
      } finally {
        fs.closeSync(opened.fd);
      }
      recheck();
      return {
        ok: true,
        sessionId,
        entries: parseTranscriptLines(tail.text, tail.truncated),
        truncated: tail.truncated,
      };
    });
  } catch (err) {
    return { ok: false, reason: err instanceof WorktreeLinkRefusal ? "unsafe" : "unreadable" };
  }
}

/**
 * `442`: the entries of JSONL text: each line that parses to a JSON object with a string `type`, in order. A line
 * that does not (half written, not JSON, an array, no `type`) is skipped. `cut`: the text starts mid-file, so its
 * first line is partial and dropped.
 */
export function parseTranscriptLines(text: string, cut = false): TranscriptEntryRecord[] {
  const lines = text.split("\n");
  if (cut) lines.shift();
  const entries: TranscriptEntryRecord[] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    let value: unknown;
    try {
      value = JSON.parse(trimmed);
    } catch {
      continue;
    }
    if (
      value &&
      typeof value === "object" &&
      !Array.isArray(value) &&
      typeof (value as { type?: unknown }).type === "string"
    )
      entries.push(value as TranscriptEntryRecord);
  }
  return entries;
}

/** The kept transcript folders' base, and one worker's folder in it. */
export function keptFolder(home: string, projectRoot: string, name: string): { root: string; dir: string } {
  return { root: path.join(home, WORKER_TRANSCRIPTS_REL), dir: workerTranscriptDir(home, projectRoot, name) };
}

/**
 * `443`: the session id of a Docker worker's newest kept transcript (the resume rule, regular files only, no link at
 * the folder), without reading it; null when there is none or the folder is refused. Never throws.
 */
export function keptTranscriptSession(home: string, projectRoot: string, name: string): string | null {
  const { root, dir } = keptFolder(home, projectRoot, name);
  try {
    if (!fs.lstatSync(dir, { throwIfNoEntry: false })) return null;
    return inFolder(root, dir, (at) => latestTranscriptSession(regularFiles(at)));
  } catch {
    return null;
  }
}

export const KEPT_TRANSCRIPT_REFUSALS: Record<Exclude<KeptTranscript, { ok: true }>["reason"], string> = {
  "no-folder": "no transcript folder is kept for this Docker worker",
  "no-session": "its kept transcript folder holds no conversation",
  unsafe: "its kept transcript is a link or not a plain file, so it was not read",
  unreadable: "its kept transcript could not be read",
};

// ── who wrote each row ───────────────────────────────────────────────────────────────────────────

/** A line the manager typed into a worker's pane: it starts with the `[manager message]` marker, in any case. */
const MANAGER_LINE = /^\s*\[manager message\]\s*/i;

/**
 * `454`: whether a text opens with the `[manager message]` marker (any case, leading blanks), the rule that shows a
 * row as the manager's. A reply from a worker's or an other session's chat that does is refused: the person's text
 * never poses as the manager's.
 */
export function opensAsManagerMessage(text: string): boolean {
  return MANAGER_LINE.test(text);
}

/** The task path the launcher's prompt names: `.claude/maestro-tasks/<task file>` (`launchCommandFor`). */
function launchTaskRel(task: string): string {
  return path.posix.join(".claude", "maestro-tasks", path.basename(task));
}

/**
 * `442` (q006): whether `text` is the prompt the launcher starts a worker of `task` with: `/maestro` and
 * `.claude/maestro-tasks/<task file>` and nothing else, typed or as Claude Code records the command. A person typing
 * the same command reads the same, so this alone never proves the launcher (`LaunchPromptCheck`).
 */
export function isLaunchPrompt(text: string, task: string): boolean {
  const t = text.trim();
  const rel = launchTaskRel(task);
  if (t === `/maestro ${rel}`) return true;
  const m = recordedCommandOf(t);
  return m !== null && m.name === "maestro" && m.args === rel;
}

/**
 * `442` (q006): what tells the launcher's prompt apart. `task`: the worker's recorded task file (null: none).
 * `firstIsLaunch`: the read starts at the session's first message, which is that prompt (the launcher sends it once,
 * as the session's opening prompt; a resume sends none). Then the first row is `launch-prompt`; any other row with
 * the same text, or that one when the read may not start at the session's start (a cut Docker transcript), is
 * `unattributed`: never the user's.
 */
export interface LaunchPromptCheck {
  task: string | null;
  firstIsLaunch: boolean;
}

/** `442` (q006): `LaunchPromptCheck` for a worker's read messages. */
export function launchPromptCheck(
  messages: ManagerMessage[],
  task: string | null,
  truncated: boolean
): LaunchPromptCheck {
  const first = messages[0];
  const firstIsLaunch =
    !truncated &&
    task !== null &&
    first?.type === "user" &&
    !first.parent_tool_use_id &&
    isLaunchPrompt(textOf(first.message), task);
  return { task, firstIsLaunch };
}

/**
 * `442`: a worker's rows from the manager page's rows, each author kept. The worker's own text is `worker` (a marked
 * question is not flagged: a worker's question is the manager's to answer); a user-turn line opening with
 * `[manager message]` (any case: the relay's line, or `send`) is `manager-message` with the marker removed, whether
 * the manager page's rule made it `input` or `user`, so a manager's line never looks like the person's. q006: the
 * launcher's prompt (`isLaunchPrompt` for `launch.task`) is `launch-prompt` when it is the first row and
 * `launch.firstIsLaunch`, else `unattributed`.
 */
export function workerConversationEntries(
  entries: ManagerConversationEntry[],
  launch: LaunchPromptCheck = { task: null, firstIsLaunch: false }
): WorkerConversationEntry[] {
  return entries.map((e, i): WorkerConversationEntry => {
    // `449`: every row keeps the time its source row carries (none when the transcript recorded none).
    const at = e.at === undefined ? {} : { at: e.at };
    if (e.kind === "manager") return { kind: "worker", id: e.id, text: e.text, ...at };
    if ((e.kind === "user" || e.kind === "input") && launch.task && isLaunchPrompt(e.text, launch.task))
      return i === 0 && launch.firstIsLaunch
        ? { kind: "launch-prompt", id: e.id, text: `/maestro ${launchTaskRel(launch.task)}`, ...at }
        : { kind: "unattributed", id: e.id, text: `/maestro ${launchTaskRel(launch.task)}`, ...at };
    if ((e.kind === "user" || e.kind === "input") && MANAGER_LINE.test(e.text))
      return { kind: "manager-message", id: e.id, text: e.text.replace(MANAGER_LINE, ""), ...at };
    if (e.kind === "input")
      return e.unattributed
        ? { kind: "unattributed", id: e.id, text: e.text, ...at }
        : { kind: "input", id: e.id, text: e.text, ...at };
    return e;
  });
}

// ── the conversation ─────────────────────────────────────────────────────────────────────────────

/** `442`: the sentence an unreadable tab shows. */
export function noReadableConversation(reason: string): string {
  return `No readable conversation: ${reason}.`;
}

/** `454`: the reply box's state on a worker's tab, from the read's pane list (display only). */
function replyBox(
  target: WorkerTarget,
  panes: HerdrPane[] | null
): Pick<WorkerConversation, "canReply" | "replyBlockedReason" | "replyFolds"> {
  const replyPane = workerReplyPane(target, panes);
  const why = replyPane.ok ? statusBlockReason(replyPane.pane.agentStatus) : replyPane.why;
  return {
    canReply: why === null,
    replyBlockedReason: why === null ? null : `Replies are off: ${why}.`,
    replyFolds: target.ongoing.worker.runtime === "docker",
  };
}

/** One worker's read: its messages, its raw chain (mid-turn messages), or why it can't be read. */
interface ReadWorker {
  messages: ManagerMessage[];
  chain: TranscriptChain | null;
  refusal: string | null;
  truncated: boolean;
}

async function dockerMessages(
  opts: Pick<WorkerConversationOptions, "readEntries" | "home">,
  projectRoot: string,
  name: string
): Promise<ReadWorker> {
  const { root, dir } = keptFolder(opts.home ?? os.homedir(), projectRoot, name);
  const kept = readKeptTranscript(root, dir);
  if (!kept.ok) return { messages: [], chain: null, refusal: KEPT_TRANSCRIPT_REFUSALS[kept.reason], truncated: false };
  let messages: ManagerMessage[] = [];
  try {
    messages = await opts.readEntries(kept.sessionId, kept.entries);
  } catch {
    messages = [];
  }
  const refusal = messages.length === 0 && kept.entries.length > 0 ? KEPT_TRANSCRIPT_REFUSALS.unreadable : null;
  // `441`'s chain over the same kept entries, unclear prompts included: the messages the worker read mid-turn.
  const collect = chainCollector({ unclear: true });
  for (const entry of kept.entries) collect.add(entry);
  return { messages, chain: collect.result(), refusal, truncated: kept.truncated };
}

/**
 * `459`: the transcript a worker's prompt answer reads, for the pane its reply lookup found: a Docker worker's kept
 * transcript (it can be written from the container: it never proves a prompt, the screen does), a host worker's pane
 * session. Empty when unreadable. Never throws.
 */
export async function workerPromptMessages(
  opts: Pick<WorkerConversationOptions, "readMessages" | "readEntries" | "home">,
  target: WorkerTarget,
  pane: HerdrPane,
  docker: boolean
): Promise<ManagerMessage[]> {
  try {
    if (docker) return (await dockerMessages(opts, target.manager.projectRoot, target.ongoing.worker.name)).messages;
    if (!pane.sessionId) return [];
    return await readManagerTranscript(opts.readMessages, pane.sessionId, [pane.cwd, target.manager.projectRoot]);
  } catch {
    return [];
  }
}

/** `459`: the prompt card of a worker whose reply pane herdr says is `blocked` (one screen read); else null. */
async function workerPrompt(
  opts: WorkerConversationOptions,
  target: WorkerTarget,
  panes: HerdrPane[] | null,
  messages: ManagerMessage[]
): Promise<WorkerConversation["prompt"]> {
  const replyPane = workerReplyPane(target, panes);
  if (!replyPane.ok || replyPane.pane.agentStatus !== "blocked") return null;
  const screen = await readScreen(opts.herdr, replyPane.pane.paneId);
  return sessionPromptView(screen, messages, replyPane.docker ? (opts.dockerKeys ?? DOCKER_PANE_KEYS_CHECKED) : true);
}

/**
 * `managers:workerConversation`: one ongoing worker's tab, read fresh (`454`: `canReply` says whether its reply box works). Host worker: its recorded pane,
 * found live in a fresh pane list (`checkWorkerLivePane`, session required), then that pane's session through the
 * SDK reader; any refusal is "no readable conversation" with "Open in herdr" disabled. Docker worker: the newest
 * session of the folder the launcher keeps for it (`readKeptTranscript`), chained by the SDK; "Open in herdr" needs
 * the pane checks without a session. Never throws for herdr or a transcript.
 */
export async function loadWorkerConversation(
  key: unknown,
  name: unknown,
  opts: WorkerConversationOptions
): Promise<WorkerConversationResult> {
  const panes = await panesOf(opts.herdr);
  const found = resolveWorkerTarget(key, name, panes);
  if (!found.ok) return found;
  const { manager, ongoing } = found.target;
  const isDocker = ongoing.worker.runtime === "docker";
  const paneCheck = checkWorkerLivePane(found.target, panes, !isDocker);
  let read: ReadWorker;
  // q006: a pane recorded as the manager's own is refused for a Docker worker's read too (fail closed).
  if (!paneCheck.ok && paneCheck.reason === "manager-pane")
    read = { messages: [], chain: null, refusal: WORKER_PANE_REFUSALS[paneCheck.reason], truncated: false };
  else if (isDocker) read = await dockerMessages(opts, manager.projectRoot, ongoing.worker.name);
  else if (!paneCheck.ok)
    read = { messages: [], chain: null, refusal: WORKER_PANE_REFUSALS[paneCheck.reason], truncated: false };
  else {
    const pane = paneCheck.pane;
    const sessionId = pane.sessionId as string;
    const dirs = [pane.cwd, manager.projectRoot];
    const [messages, chain] = await Promise.all([
      readManagerTranscript(opts.readMessages, sessionId, dirs),
      opts.readChain ? readAbsorbedChain(opts.readChain, sessionId, dirs) : null,
    ]);
    read = { messages, chain, refusal: null, truncated: false };
  }
  const all = read.refusal
    ? []
    : workerConversationEntries(
        conversationEntries(read.messages, absorbedRows(read.messages, read.chain)),
        launchPromptCheck(read.messages, ongoing.tab.task, read.truncated)
      );
  const conversation: WorkerConversation = {
    key: manager.key,
    worker: ongoing.tab,
    readable: read.refusal === null,
    unreadableReason: read.refusal === null ? null : noReadableConversation(read.refusal),
    canFocus: paneCheck.ok,
    focusBlockedReason: paneCheck.ok ? null : `"Open in herdr" is off: ${WORKER_PANE_REFUSALS[paneCheck.reason]}.`,
    ...replyBox(found.target, panes),
    prompt: await workerPrompt(opts, found.target, panes, read.messages),
    entries: all.slice(-MANAGER_PAGE_MAX_ENTRIES),
    omittedEntries: Math.max(0, all.length - MANAGER_PAGE_MAX_ENTRIES),
    truncated: read.truncated,
  };
  return { ok: true, conversation };
}

/**
 * `managers:focusWorker`: "Open in herdr" on a worker's tab: focuses its recorded pane, found again in a fresh pane
 * list under the same checks as its tab (a host worker's pane must carry a session). Focus only: nothing is typed.
 */
export async function focusWorker(key: unknown, name: unknown, herdr: HerdrPort): Promise<ManagerFocusResult> {
  const panes = await panesOf(herdr);
  const found = resolveWorkerTarget(key, name, panes);
  if (!found.ok) return { ok: false, reason: "unknown", message: found.message };
  const check = checkWorkerLivePane(found.target, panes, found.target.ongoing.worker.runtime !== "docker");
  if (!check.ok)
    return { ok: false, reason: "not-live", message: `Not opened: ${WORKER_PANE_REFUSALS[check.reason]}.` };
  const done = await herdr.focusPane(check.pane.paneId);
  return done.ok ? { ok: true } : { ok: false, reason: "failed", message: `herdr could not open it: ${done.error}` };
}

// ── live updates ─────────────────────────────────────────────────────────────────────────────────

/** `442`: a shown worker main watches: its manager key, name, recorded pane and where its transcript is. */
export interface WatchedWorker {
  key: string;
  name: string;
  pane: string | null;
  runtime: "docker" | "host" | null;
  projectRoot: string;
  /** A host worker's live session and pane folder, when its pane passed the checks at the last header read. */
  sessionId: string | null;
  cwd: string | null;
}

/** `442`: one ongoing worker as main watches it (a host worker's session from the same pane list). */
function watchedWorker(manager: ManagerTarget, ongoing: OngoingWorker, panes: HerdrPane[] | null): WatchedWorker {
  const check =
    ongoing.worker.runtime === "docker" ? null : checkWorkerLivePane({ kind: "worker", manager, ongoing }, panes, true);
  return {
    key: manager.key,
    name: ongoing.worker.name,
    pane: ongoing.pane,
    runtime: ongoing.tab.runtime,
    projectRoot: manager.projectRoot,
    sessionId: check?.ok ? check.pane.sessionId : null,
    cwd: check?.ok ? check.pane.cwd : null,
  };
}

/** A host session's transcript stamp (`storedTranscriptStamp`). Never throws. */
export type SessionStamp = (sessionId: string, dir: string) => Promise<string | null>;

/**
 * `442`: a stamp of a watched worker's transcript, read without reading the transcript: a Docker worker's newest kept
 * file's name, size and mtime (links skipped); a host worker's session file stamp. Null when none. Never throws.
 */
export async function workerTranscriptStamp(
  w: WatchedWorker,
  stamp: SessionStamp,
  home: string = os.homedir()
): Promise<string | null> {
  try {
    if (w.runtime === "docker") {
      const { root, dir } = keptFolder(home, w.projectRoot, w.name);
      if (!fs.lstatSync(dir, { throwIfNoEntry: false })) return null;
      return inFolder(root, dir, (at) => {
        const files = regularFiles(at);
        const id = latestTranscriptSession(files);
        const f = id ? files.find((x) => x.name === `${id}.jsonl`) : undefined;
        return f ? `${f.name}:${f.size}:${f.mtimeMs}` : null;
      });
    }
    if (!w.sessionId) return null;
    for (const dir of [...new Set([w.cwd ?? "", w.projectRoot].filter(Boolean))]) {
      const s = await stamp(w.sessionId, dir);
      if (s) return `${w.sessionId}:${s}`;
    }
    return null;
  } catch {
    return null;
  }
}

/** How often main checks the shown workers' transcript stamps while a manager page shows worker tabs. */
export const WORKER_STAMP_POLL_MS = 5000;

/**
 * `442`: which watched workers' transcripts changed since the last check, so their open tab reloads while herdr's
 * status stays `working` and no event comes. The first check of a worker only records it; workers no longer passed
 * are forgotten.
 */
export function workerStampWatcher(stampOf: (w: WatchedWorker) => Promise<string | null>): {
  check(workers: WatchedWorker[]): Promise<WatchedWorker[]>;
} {
  const last = new Map<string, string | null>();
  const id = (w: WatchedWorker) => JSON.stringify([w.key, w.name]);
  return {
    async check(workers) {
      const changed: WatchedWorker[] = [];
      const seen = new Set<string>();
      for (const w of workers) {
        const k = id(w);
        seen.add(k);
        const s = await stampOf(w);
        if (last.has(k) && last.get(k) !== s) changed.push(w);
        last.set(k, s);
      }
      for (const k of [...last.keys()]) if (!seen.has(k)) last.delete(k);
      return changed;
    },
  };
}
