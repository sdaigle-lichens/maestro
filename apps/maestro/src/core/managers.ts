// `267`: what the managers rail shows. Live epic managers found in herdr across EVERY workspace and project
// (avatars), plus the OPEN project's closed managers (the "Not running" group), plus the one line its
// "Copy start command" button copies.
//
// App-only, never bundled into the plugin: epics.ts and manager-channels.ts are read here, never changed.
// herdr comes in through an injected `HerdrPort` (herdr-client.ts) and transcripts through an injected
// `readMessages` (`readStoredMessages` in agent-sdk.ts, the SDK's `getSessionMessages`), so the whole
// module runs over tmp dirs and fakes in tests. `src/main` owns the poll, the cache and the seen file's path.
//
// The join (EPIC.md "Managers are found by session id"): pane cwd -> its git root -> the main checkout ->
// `.claude/epics/*/state.json`. A pane whose Claude session id is an epic's `manager.session_id` is that
// epic's manager. For an epic no pane matched by id (an old epic with no id, a manager after `/clear`), a
// pane whose title equals the recorded manager name is its manager, with `rerunSetManager` set.

import fs from "node:fs";
import path from "node:path";

import type { ClosedManager, ManagerAvatar, ManagerStartLine, ManagersSnapshot } from "./contracts.js";
import {
  isManagerSessionLive,
  listEpics,
  MANAGER_MESSAGE_MARKER,
  openManagerPlan,
  readEpicState,
  type EpicState,
} from "./epics.js";
import type { HerdrPane, HerdrPort } from "./herdr-client.js";
import { CHANNEL_DIALOG_NOTICE, managerChannelsView } from "./manager-channels.js";
import { MANAGER_QUESTION_MARKER } from "./manager-question-gate.js";
import { shellQuoteAlways } from "./runtime-helpers.js";
import { readTaskTracker } from "./tasks.js";
import { mainCheckoutRoot } from "./worktree.js";

// ── identity: key, initials, colour ─────────────────────────────────────────────────────────────────

/** `<main checkout root>#<slug>`. A slug never holds `#`, so the last `#` splits it. */
export function managerKey(projectRoot: string, slug: string): string {
  return `${projectRoot}#${slug}`;
}

/** The inverse of `managerKey`, or null for a key without a `#`. */
export function parseManagerKey(key: string): { projectRoot: string; slug: string } | null {
  const at = key.lastIndexOf("#");
  if (at <= 0 || at === key.length - 1) return null;
  return { projectRoot: key.slice(0, at), slug: key.slice(at + 1) };
}

/** One or two capitals: the first letters of the slug's first two words, else its first two characters. */
export function managerInitials(slug: string): string {
  const words = slug.split(/[^A-Za-z0-9]+/).filter(Boolean);
  if (words.length === 0) return "?";
  const letters = words.length > 1 ? words[0][0] + words[1][0] : words[0].slice(0, 2);
  return letters.toUpperCase();
}

/** The fixed palette. Order is part of the contract: reordering it recolours every manager. */
export const MANAGER_PALETTE = [
  "#e11d48",
  "#ea580c",
  "#ca8a04",
  "#16a34a",
  "#0d9488",
  "#0284c7",
  "#4f46e5",
  "#9333ea",
  "#c026d3",
  "#64748b",
] as const;

/** FNV-1a over the key's UTF-16 code units: stable across runs and machines, unlike any built-in hash. */
function stableHash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

export function managerColor(key: string): string {
  return MANAGER_PALETTE[stableHash(key) % MANAGER_PALETTE.length];
}

// ── git root ──────────────────────────────────────────────────────────────────────────────────────

/** The nearest folder at or above `dir` holding a `.git` (a folder, or a worktree's file), or null. Reads only. */
export function gitRootOf(dir: string): string | null {
  if (!dir || !path.isAbsolute(dir)) return null;
  let cur = path.resolve(dir);
  for (;;) {
    if (fs.existsSync(path.join(cur, ".git"))) return cur;
    const up = path.dirname(cur);
    if (up === cur) return null;
    cur = up;
  }
}

// ── transcripts ───────────────────────────────────────────────────────────────────────────────────

/** One stored message as `readStoredMessages` hands it over; every field but `type` is read tolerantly. */
export interface ManagerMessage {
  type: string;
  message: unknown;
  uuid?: unknown;
  parent_tool_use_id?: unknown;
}

/** Reads one session's messages, given the folder the session ran in. Never throws (`[]` when unreadable). */
export type ReadMessages = (sessionId: string, dir: string) => Promise<ManagerMessage[]>;

/** What the rail needs from one transcript. */
export interface TranscriptFacts {
  /** The newest marked plain question has no later user reply. */
  openQuestion: boolean;
  /** An id for the newest manager text message (its uuid, else its position), or null when it wrote none. */
  lastMessageId: string | null;
}

/** The text of a message's content: a string, or its `text` blocks joined. Tool calls and results are not text. */
function textOf(message: unknown): string {
  if (!message || typeof message !== "object") return "";
  const content = (message as Record<string, unknown>).content;
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .map((b) =>
      b && typeof b === "object" && (b as Record<string, unknown>).type === "text"
        ? (b as Record<string, unknown>).text
        : null
    )
    .filter((t): t is string => typeof t === "string")
    .join("\n");
}

/**
 * A user message that answers a question: typed text from the person. Not a tool result (no text), not a
 * subagent's message, not a `[manager message]` line a worker or the app typed into the pane, and not text
 * that opens with a tag (`<channel ...>`, `<command-name>`, `<local-command-stdout>`, a system reminder).
 */
export function isUserReply(m: ManagerMessage): boolean {
  if (m.type !== "user" || m.parent_tool_use_id) return false;
  const text = textOf(m.message).trim();
  return text !== "" && !text.startsWith(MANAGER_MESSAGE_MARKER) && !text.startsWith("<");
}

function isManagerText(m: ManagerMessage): boolean {
  return m.type === "assistant" && !m.parent_tool_use_id && textOf(m.message).trim() !== "";
}

/** The badge and dot facts of one transcript, oldest message first. */
export function transcriptFacts(messages: ManagerMessage[]): TranscriptFacts {
  let lastQuestion = -1;
  let lastReply = -1;
  let lastText = -1;
  messages.forEach((m, i) => {
    if (isManagerText(m)) {
      lastText = i;
      if (textOf(m.message).includes(MANAGER_QUESTION_MARKER)) lastQuestion = i;
    } else if (isUserReply(m)) lastReply = i;
  });
  const uuid = lastText >= 0 ? messages[lastText].uuid : null;
  return {
    openQuestion: lastQuestion >= 0 && lastQuestion > lastReply,
    lastMessageId: lastText < 0 ? null : typeof uuid === "string" && uuid ? uuid : `#${lastText}`,
  };
}

/** How long a transcript's facts are reused while its pane's state and title stay the same (`267` q002). */
export const TRANSCRIPT_MAX_AGE_MS = 30_000;

/** One manager's cached transcript facts, and the pane values they were read under. */
export interface TranscriptEntry {
  sessionId: string;
  agentStatus: string | null;
  title: string;
  readAt: number;
  facts: TranscriptFacts;
}

/** Held by main across polls: key -> entry. A snapshot prunes keys that no longer have an avatar. */
export type TranscriptCache = Map<string, TranscriptEntry>;

// ── seen record ──────────────────────────────────────────────────────────────────────────────────

/** key -> when the user last opened that manager, and the newest manager message it had then. */
export type SeenRecord = Record<string, { at: string; lastMessageId: string | null }>;

/** The seen file, tolerantly: missing, unreadable or malformed reads as empty; a malformed entry is dropped. */
export function readSeen(seenFile: string): SeenRecord {
  let doc: unknown;
  try {
    doc = JSON.parse(fs.readFileSync(seenFile, "utf8"));
  } catch {
    return {};
  }
  if (!doc || typeof doc !== "object" || Array.isArray(doc)) return {};
  const out: SeenRecord = {};
  for (const [key, v] of Object.entries(doc as Record<string, unknown>)) {
    if (!v || typeof v !== "object") continue;
    const e = v as Record<string, unknown>;
    if (typeof e.at !== "string") continue;
    out[key] = { at: e.at, lastMessageId: typeof e.lastMessageId === "string" ? e.lastMessageId : null };
  }
  return out;
}

/** Records that the user opened `key` at `at`, having seen up to `lastMessageId`. Atomic write; returns the record. */
export function markSeen(seenFile: string, key: string, at: Date, lastMessageId: string | null): SeenRecord {
  const record = { ...readSeen(seenFile), [key]: { at: at.toISOString(), lastMessageId } };
  fs.mkdirSync(path.dirname(seenFile), { recursive: true });
  const tmp = `${seenFile}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(record, null, 2) + "\n");
  fs.renameSync(tmp, seenFile);
  return record;
}

// ── snapshot ─────────────────────────────────────────────────────────────────────────────────────

export interface SnapshotOptions {
  herdr: HerdrPort;
  /** The project open in the app, or null. Only its epics can be "Not running". */
  openProjectRoot: string | null;
  readMessages: ReadMessages;
  seen: SeenRecord;
  /** ms since the epoch; the liveness checks and the cache age read it. */
  now?: number;
  /** Main's cache; omitted, every transcript is read. */
  transcripts?: TranscriptCache;
}

function stateOf(agentStatus: string | null): ManagerAvatar["state"] {
  if (agentStatus === "working") return "working";
  if (agentStatus === "blocked") return "blocked";
  return "waiting";
}

/** A state read that never throws (a container's stale-view refusal, a malformed file): null. */
function safeState(root: string, slug: string): EpicState | null {
  try {
    return readEpicState(root, slug);
  } catch {
    return null;
  }
}

interface ProjectEpics {
  root: string;
  epics: { slug: string; state: EpicState }[];
}

function epicsOf(root: string): ProjectEpics {
  return {
    root,
    epics: listEpics(root).flatMap((slug) => {
      const state = safeState(root, slug);
      return state ? [{ slug, state }] : [];
    }),
  };
}

interface Match {
  root: string;
  slug: string;
  pane: HerdrPane;
  rerunSetManager: boolean;
}

/** The pane-to-epic join, per main checkout: ids first, then the title fallback for epics no id matched. */
function joinPanes(panes: HerdrPane[]): Match[] {
  const byRoot = new Map<string, { project: ProjectEpics; panes: HerdrPane[] }>();
  for (const pane of panes) {
    const git = gitRootOf(pane.cwd);
    if (!git) continue;
    const root = mainCheckoutRoot(git);
    let entry = byRoot.get(root);
    if (!entry) {
      entry = { project: epicsOf(root), panes: [] };
      byRoot.set(root, entry);
    }
    entry.panes.push(pane);
  }
  const matches: Match[] = [];
  for (const { project, panes: here } of byRoot.values()) {
    const used = new Set<string>();
    const matched = new Set<string>();
    for (const { slug, state } of project.epics) {
      const id = state.manager?.session_id;
      const pane = id ? here.find((p) => p.sessionId === id && !used.has(p.paneId)) : undefined;
      if (!pane) continue;
      used.add(pane.paneId);
      matched.add(slug);
      matches.push({ root: project.root, slug, pane, rerunSetManager: false });
    }
    for (const { slug, state } of project.epics) {
      const name = state.manager?.name;
      if (matched.has(slug) || !name) continue;
      const pane = here.find((p) => p.title === name && !used.has(p.paneId));
      if (!pane) continue;
      used.add(pane.paneId);
      matches.push({
        root: project.root,
        slug,
        pane,
        rerunSetManager: pane.sessionId !== null && pane.sessionId !== (state.manager?.session_id ?? null),
      });
    }
  }
  return matches;
}

async function factsFor(match: Match, key: string, opts: SnapshotOptions, now: number): Promise<TranscriptFacts> {
  const { pane } = match;
  const none: TranscriptFacts = { openQuestion: false, lastMessageId: null };
  if (!pane.sessionId) return none;
  const cached = opts.transcripts?.get(key);
  if (
    cached &&
    cached.sessionId === pane.sessionId &&
    cached.agentStatus === pane.agentStatus &&
    cached.title === pane.title &&
    now - cached.readAt < TRANSCRIPT_MAX_AGE_MS
  )
    return cached.facts;
  const dirs = [...new Set([pane.cwd, match.root].filter(Boolean))];
  let messages: ManagerMessage[] = [];
  for (const dir of dirs) {
    try {
      messages = await opts.readMessages(pane.sessionId, dir);
    } catch {
      messages = [];
    }
    if (messages.length > 0) break;
  }
  const facts = transcriptFacts(messages);
  opts.transcripts?.set(key, {
    sessionId: pane.sessionId,
    agentStatus: pane.agentStatus,
    title: pane.title,
    readAt: now,
    facts,
  });
  return facts;
}

/** The open project's epics with unfinished tasks, no live manager and no avatar. Needs no herdr. */
function closedManagers(openProjectRoot: string | null, avatarKeys: Set<string>, now: number): ClosedManager[] {
  if (!openProjectRoot) return [];
  const root = mainCheckoutRoot(openProjectRoot);
  let tracker: ReturnType<typeof readTaskTracker>;
  try {
    tracker = readTaskTracker(root);
  } catch {
    tracker = {};
  }
  const open = new Map<string, number>();
  for (const entry of Object.values(tracker)) {
    if (entry.epic && entry.status !== "done") open.set(entry.epic, (open.get(entry.epic) ?? 0) + 1);
  }
  return epicsOf(root).epics.flatMap(({ slug, state }) => {
    const key = managerKey(root, slug);
    const openTasks = open.get(slug) ?? 0;
    const manager = state.manager?.name ?? null;
    if (openTasks === 0 || avatarKeys.has(key)) return [];
    if (manager && isManagerSessionLive(root, manager, now)) return [];
    return [
      {
        key,
        slug,
        projectName: path.basename(root),
        projectRoot: root,
        initials: managerInitials(slug),
        color: managerColor(key),
        manager,
        openTasks,
      },
    ];
  });
}

/** Everything the rail draws, in one call. Never throws for herdr: absent or unreadable is `unavailable`. */
export async function snapshotManagers(opts: SnapshotOptions): Promise<ManagersSnapshot> {
  const now = opts.now ?? Date.now();
  let panes: HerdrPane[] | null = null;
  try {
    panes = await opts.herdr.listPanes();
  } catch {
    panes = null;
  }
  const avatars: ManagerAvatar[] = [];
  for (const match of panes ? joinPanes(panes) : []) {
    const key = managerKey(match.root, match.slug);
    const facts = await factsFor(match, key, opts, now);
    const state = stateOf(match.pane.agentStatus);
    const needsYou = state === "blocked" || facts.openQuestion;
    const seenId = opts.seen[key]?.lastMessageId ?? null;
    avatars.push({
      key,
      slug: match.slug,
      projectName: path.basename(match.root),
      projectRoot: match.root,
      paneId: match.pane.paneId,
      initials: managerInitials(match.slug),
      color: managerColor(key),
      state,
      needsYou,
      unread: !needsYou && facts.lastMessageId !== null && facts.lastMessageId !== seenId,
      rerunSetManager: match.rerunSetManager,
    });
  }
  avatars.sort((a, b) => a.projectName.localeCompare(b.projectName) || a.slug.localeCompare(b.slug));
  const keys = new Set(avatars.map((a) => a.key));
  if (opts.transcripts)
    for (const key of [...opts.transcripts.keys()]) if (!keys.has(key)) opts.transcripts.delete(key);
  return {
    herdr: panes ? "ok" : "unavailable",
    avatars,
    notRunning: closedManagers(opts.openProjectRoot, keys, now),
  };
}

// ── copy start command ───────────────────────────────────────────────────────────────────────────

/**
 * The one line "Copy start command" copies: `cd <launchFrom, shell-quoted> && <plan.command>`, both from
 * `openManagerPlan()` at click time (never rebuilt here). A manager that became live since the list was
 * drawn gets `live` and nothing to copy: never a second session of it. `home` is for tests.
 */
export function startLine(projectRoot: string, slug: string, at: number = Date.now(), home?: string): ManagerStartLine {
  let plan: ReturnType<typeof openManagerPlan>;
  try {
    plan = home === undefined ? openManagerPlan(projectRoot, slug, at) : openManagerPlan(projectRoot, slug, at, home);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const name = safeState(projectRoot, slug)?.manager?.name;
    if (name && isManagerSessionLive(projectRoot, name, at))
      return { ok: false, reason: "live", message: `The manager of "${slug}" is already running: nothing was copied.` };
    return { ok: false, reason: "error", message };
  }
  const notices: string[] = [];
  if (plan.channels === "unknown-marketplace") {
    const why = managerChannelsView(true, null, null).marketplaceWarning;
    notices.push(`Copied without the channel flag. ${why ?? ""}`.trim());
  }
  if (plan.channels === "on") notices.push(CHANNEL_DIALOG_NOTICE);
  if (plan.channelsBlocked)
    notices.push(
      `A manager reported the channel as blocked by your organization's policy (${plan.channelsBlocked.reportedAt}), so the channel will not wake this manager.`
    );
  return { ok: true, line: `cd ${shellQuoteAlways(plan.launchFrom)} && ${plan.command}`, notices };
}
