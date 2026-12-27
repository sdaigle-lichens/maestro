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

import type {
  ClosedManager,
  ManagerAvatar,
  ManagerQuestionOption,
  ManagerStartLine,
  ManagersSnapshot,
} from "./contracts.js";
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
  /** `414`: when the transcript recorded it (an ISO string from the SDK); read only for the page's user rows. */
  timestamp?: unknown;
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
export function textOf(message: unknown): string {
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

/** An opening tag at the very start: `<name` (a letter, then letters, digits, `_`, `-`), optional attributes, `>`. */
const OPENING_TAG = /^<([A-Za-z][\w-]*)(?:\s[^>]*)?>/;

/**
 * Text Claude Code or a channel put in the user's turn, not the person: it opens with a tag that the same text
 * also closes (`<channel source="epic" ...>...</channel>`, `<command-message>...</command-message>`,
 * `<local-command-stdout>...</local-command-stdout>`, `<system-reminder>...</system-reminder>`). `268`: a
 * person's reply that merely starts with `<` (`<3`, `< 2`, `<- the first one`, `<option 2>`) is not one.
 */
export function opensWithHarnessTag(text: string): boolean {
  const m = OPENING_TAG.exec(text);
  return m !== null && text.includes(`</${m[1]}>`);
}

/**
 * A user message that answers a question: typed text from the person. Not a tool result (no text), not a
 * subagent's message, not a `[manager message]` line a worker or the app typed into the pane, and not a block
 * the harness wrapped in a tag (`opensWithHarnessTag`). Text that only starts with `<` is a reply (`268`).
 */
export function isUserReply(m: ManagerMessage): boolean {
  if (m.type !== "user" || m.parent_tool_use_id) return false;
  const text = textOf(m.message).trim();
  return text !== "" && !text.startsWith(MANAGER_MESSAGE_MARKER) && !opensWithHarnessTag(text);
}

/** An assistant message of the manager itself (not a subagent's) that carries text. */
export function isManagerText(m: ManagerMessage): boolean {
  return m.type === "assistant" && !m.parent_tool_use_id && textOf(m.message).trim() !== "";
}

/** A manager text message carrying `MANAGER_QUESTION_MARKER`: a marked plain question (`266`). */
export function isMarkedQuestion(m: ManagerMessage): boolean {
  return isManagerText(m) && textOf(m.message).includes(MANAGER_QUESTION_MARKER);
}

/**
 * The index of the open marked question: the newest marked question with no user reply after it, else -1.
 * Reports, channel lines and the manager's own status text in between do not close it (`268`: the page pins
 * it); only a reply from the person does. The badge (`transcriptFacts`) and the page share this one rule.
 */
export function openQuestionIndex(messages: ManagerMessage[]): number {
  let lastQuestion = -1;
  let lastReply = -1;
  messages.forEach((m, i) => {
    if (isMarkedQuestion(m)) lastQuestion = i;
    else if (isUserReply(m)) lastReply = i;
  });
  return lastQuestion > lastReply ? lastQuestion : -1;
}

/** An option line: optional indent, a 1-2 digit number, `.`, whitespace, then text. */
const OPTION_LINE = /^\s*(\d{1,2})\.\s+(\S.*)$/;
/** A Markdown code fence: its lines are never options, and a fence ends a run. */
const FENCE_LINE = /^\s*(```|~~~)/;

/**
 * `362`: the numbered options of a marked plain question in the maestro-manager skill's format (the
 * `[maestro-question]` line, the question, options `1.`, `2.`, ..., then a line inviting an answer).
 *
 * Only text after the marker is read. A run starts at an option line numbered 1 and goes on while each
 * next option line carries the next number. An indented non-blank line continues the current option; blank
 * lines inside a run are skipped. Anything else (an unindented prose line such as the invitation, a code
 * fence, an option line out of sequence) ends the run. The LAST run of two or more options is the answer, so a
 * numbered list inside the question body before the real options is passed over. No such run: `[]`, and the
 * page shows the question as plain text.
 */
export function markedQuestionOptions(text: string): ManagerQuestionOption[] {
  return parseMarkedQuestion(text).options;
}

/**
 * `362`: the question as the page shows it above the option list: `text` without the parsed option run (its
 * option lines, continuation lines and the blank lines between them), so the question and the closing
 * invitation stay. A run of blank lines left where the options were becomes one. With no options parsed it is
 * `text` trimmed, unchanged.
 */
export function questionTextWithoutOptions(text: string): string {
  const { lines, range } = parseMarkedQuestion(text);
  if (!range) return text.trim();
  return [...lines.slice(0, range.first), ...lines.slice(range.last + 1)]
    .join("\n")
    .replace(/\n[ \t]*\n(?:[ \t]*\n)+/g, "\n\n")
    .trim();
}

type OptionRun = { number: number; parts: string[] }[];

/** The parser behind both: the options and the line range (inclusive, into `lines`) their run spans. */
function parseMarkedQuestion(text: string): {
  lines: string[];
  options: ManagerQuestionOption[];
  range: { first: number; last: number } | null;
} {
  const lines = text.split(/\r?\n/);
  const markerLine = lines.findIndex((l) => l.includes(MANAGER_QUESTION_MARKER));
  if (markerLine < 0) return { lines, options: [], range: null };
  let best: OptionRun = [];
  let bestRange: { first: number; last: number } | null = null;
  let run: OptionRun = [];
  let first = -1;
  let last = -1;
  let inFence = false;
  const close = () => {
    if (run.length >= 2) {
      best = run;
      bestRange = { first, last };
    }
    run = [];
  };
  for (let i = markerLine; i < lines.length; i++) {
    const full = lines[i] as string;
    // On the marker's own line, only the text after the marker is read.
    const line =
      i === markerLine ? full.slice(full.indexOf(MANAGER_QUESTION_MARKER) + MANAGER_QUESTION_MARKER.length) : full;
    if (FENCE_LINE.test(line)) {
      close();
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    const m = OPTION_LINE.exec(line);
    if (m) {
      const n = Number(m[1]);
      if (n === 1) {
        close();
        run = [{ number: 1, parts: [(m[2] as string).trim()] }];
        first = i;
        last = i;
        continue;
      }
      if (run.length > 0 && n === run.length + 1) {
        run.push({ number: n, parts: [(m[2] as string).trim()] });
        last = i;
        continue;
      }
      close();
      continue;
    }
    if (line.trim() === "") continue;
    if (run.length > 0 && /^\s/.test(line)) {
      (run[run.length - 1] as { parts: string[] }).parts.push(line.trim());
      last = i;
      continue;
    }
    close();
  }
  close();
  const options = best.map(({ number, parts }) => {
    const option = parts.join(" ");
    return { number, text: option, reply: `${number}. ${option}` };
  });
  // A run on the marker's own line would drop the marker with it: keep the full text then.
  const range = bestRange as { first: number; last: number } | null;
  return { lines, options, range: range && range.first > markerLine ? range : null };
}

/** A message's id: its uuid, else `#<index>`. */
export function messageId(m: ManagerMessage, index: number): string {
  return typeof m.uuid === "string" && m.uuid ? m.uuid : `#${index}`;
}

/** The badge and dot facts of one transcript, oldest message first. */
export function transcriptFacts(messages: ManagerMessage[]): TranscriptFacts {
  let lastText = -1;
  messages.forEach((m, i) => {
    if (isManagerText(m)) lastText = i;
  });
  return {
    openQuestion: openQuestionIndex(messages) >= 0,
    lastMessageId: lastText < 0 ? null : messageId(messages[lastText], lastText),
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

export function stateOf(agentStatus: string | null): ManagerAvatar["state"] {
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

/** A live manager's pane, as the join finds it. */
export interface LiveManager {
  projectRoot: string;
  slug: string;
  pane: HerdrPane;
}

/**
 * `268`: the pane that is `slug`'s manager in `projectRoot` (a main checkout), by the same join the rail uses
 * (ids first, then the title fallback), over the panes of that checkout only. Null when none is.
 */
export function findLiveManager(panes: HerdrPane[], projectRoot: string, slug: string): LiveManager | null {
  const here = panes.filter((p) => {
    const git = gitRootOf(p.cwd);
    return git !== null && mainCheckoutRoot(git) === projectRoot;
  });
  const match = joinPanes(here).find((m) => m.root === projectRoot && m.slug === slug);
  return match ? { projectRoot, slug, pane: match.pane } : null;
}

/** One manager's transcript, tried in each folder in turn (the pane's cwd, then the main checkout); never throws. */
export async function readManagerTranscript(
  read: ReadMessages,
  sessionId: string,
  dirs: string[]
): Promise<ManagerMessage[]> {
  for (const dir of [...new Set(dirs.filter(Boolean))]) {
    let messages: ManagerMessage[] = [];
    try {
      messages = await read(sessionId, dir);
    } catch {
      messages = [];
    }
    if (messages.length > 0) return messages;
  }
  return [];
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
  const messages = await readManagerTranscript(opts.readMessages, pane.sessionId, [pane.cwd, match.root]);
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
