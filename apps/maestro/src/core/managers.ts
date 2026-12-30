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
  ManagerLiveWorker,
  ManagerQuestionOption,
  ManagerTaskRef,
  ManagerStartLine,
  ManagersSnapshot,
} from "./contracts.js";
import {
  isManagerSessionLive,
  listEpics,
  listTaskScopes,
  MANAGER_MESSAGE_MARKER,
  openManagerPlan,
  readEpicState,
  taskScopeNumber,
  type EpicState,
} from "./epics.js";
import type { HerdrPane, HerdrPort } from "./herdr-client.js";
import { CHANNEL_DIALOG_NOTICE, managerChannelsView } from "./manager-channels.js";
import { pendingApproval, pendingToolUses, WAITING_STATUSES } from "./manager-menu.js";
import { MANAGER_QUESTION_MARKER } from "./manager-question-gate.js";
import { shellQuoteAlways } from "./runtime-helpers.js";
import { storedSessionName, type StoredSessionName } from "./session-name.js";
import { isValidSessionId } from "./session-paths.js";
import { readTaskTracker, tasksDirFor } from "./tasks.js";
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

/**
 * `435`: what a session key's slug starts with. A session key is `<main checkout root>#session:<session id>`: an
 * epic slug never holds a colon, so it can never equal an epic key.
 */
export const SESSION_KEY_PREFIX = "session:";

/** `435`: the key of the non-epic manager running as `sessionId` in `projectRoot` (a main checkout). */
export function sessionManagerKey(projectRoot: string, sessionId: string): string {
  return managerKey(projectRoot, `${SESSION_KEY_PREFIX}${sessionId}`);
}

/** `435`: the session id a key's slug names (`session:<valid id>`), else null (an epic slug, or anything else). */
export function sessionIdOfSlug(slug: string): string | null {
  if (!slug.startsWith(SESSION_KEY_PREFIX)) return null;
  const id = slug.slice(SESSION_KEY_PREFIX.length);
  return isValidSessionId(id) ? id : null;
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
  /** `448`: that open question's message id (`messageId`), or null. */
  questionId: string | null;
  /** An id for the newest manager text message (its uuid, else its position), or null when it wrote none. */
  lastMessageId: string | null;
  /** `445`: the one pending tool call is a marked approval question (`pendingApproval`, `manager-menu.ts`). */
  approvalPending: boolean;
  /** `448`: the pending approval's tool call id while `approvalPending`, else null. */
  approvalId: string | null;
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

// ── 436: what closes a marked question ──────────────────────────────────────────────────────────────

/** `436`: the start of the user entry Claude Code writes after a compaction: its summary, never typed. */
export const COMPACTION_SUMMARY_PREFIX = "This session is being continued from a previous conversation";
/** `436`: the line Claude Code records when the person interrupts a turn: not text the person typed. */
export const INTERRUPTION_PREFIX = "[Request interrupted by user";

/**
 * `436`: a reply the person typed into the chat: `isUserReply`, minus the two user entries Claude Code writes
 * itself (a compaction summary and an interruption line). `isUserReply` stays as it was for
 * `pendingToolUses` (`manager-menu.ts`): which pending menu is recognised does not change.
 */
export function isTypedReply(m: ManagerMessage): boolean {
  if (!isUserReply(m)) return false;
  const text = textOf(m.message).trim();
  return !text.startsWith(COMPACTION_SUMMARY_PREFIX) && !text.startsWith(INTERRUPTION_PREFIX);
}

function contentBlocks(message: unknown): Record<string, unknown>[] {
  if (!message || typeof message !== "object") return [];
  const content = (message as Record<string, unknown>).content;
  return Array.isArray(content)
    ? content.filter((b): b is Record<string, unknown> => !!b && typeof b === "object")
    : [];
}

/** A tool result's text: its string content, or its `text` blocks joined; null when it has neither. */
function toolResultText(content: unknown): string | null {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return null;
  const texts = content.flatMap((b) =>
    b && typeof b === "object" && (b as Record<string, unknown>).type === "text"
      ? [(b as Record<string, unknown>).text]
      : []
  );
  return texts.length > 0 && texts.every((t): t is string => typeof t === "string") ? texts.join("\n") : null;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * `436`: how one answered `AskUserQuestion` was answered, from its tool result's text alone (the SDK's
 * `getSessionMessages` drops the entry's `toolUseResult`). Claude Code writes each answer as
 * `"<question>"="<answer>"`, quotes unescaped:
 *
 * - `free-text`: some question's answer is not one of that question's own option labels (the person typed it);
 * - `option`: every answered question was answered by one of its listed labels (Approve, Reject, ...);
 * - `none`: an errored or refused result, or a dismissed menu (`The user did not answer the questions.`);
 * - `unknown`: the text cannot tell free text from a listed option (a multi-select question, an input or a
 *   result of another shape). An `unknown` answer never closes a question.
 */
export type MenuAnswerKind = "free-text" | "option" | "none" | "unknown";

export function menuAnswerKind(input: unknown, result: Record<string, unknown>): MenuAnswerKind {
  if (result.is_error === true) return "none";
  const text = toolResultText(result.content);
  const questions = (input as { questions?: unknown } | null | undefined)?.questions;
  if (text === null || !Array.isArray(questions) || questions.length === 0) return "unknown";
  const kinds = questions.map((raw): MenuAnswerKind => {
    const q = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : null;
    if (!q || typeof q.question !== "string" || q.question === "") return "unknown";
    const head = `"${q.question}"="`;
    const at = text.indexOf(head);
    if (at < 0) return "none";
    if (q.multiSelect === true) return "unknown";
    const options = Array.isArray(q.options) ? q.options : [];
    const labels = options.map((o) =>
      typeof o === "string" ? o : o && typeof o === "object" ? (o as Record<string, unknown>).label : null
    );
    if (labels.length === 0 || !labels.every((l): l is string => typeof l === "string" && l !== "")) return "unknown";
    const rest = text.slice(at + head.length);
    const listed = labels.some((l) => new RegExp(`^${escapeRegExp(l)}"(?:$|[.,;\\s])`).test(rest));
    return listed ? "option" : "free-text";
  });
  if (kinds.includes("free-text")) return "free-text";
  if (kinds.includes("unknown")) return "unknown";
  return kinds.includes("option") ? "option" : "none";
}

/**
 * `436`: the indexes after `after` of the entries that close a marked question asked at `after`: a typed reply
 * (`isTypedReply`), or the result of one of the manager's own `AskUserQuestion` calls, paired by tool-use id,
 * answered with free text (`menuAnswerKind`). A listed option, a dismissed, errored or refused menu, a worker's
 * or channel's message, a compaction summary and an interruption line never close it. `after` = -1 scans all.
 */
export function closingIndexes(messages: ManagerMessage[], after: number): number[] {
  const asks = new Map<string, unknown>();
  const closing: number[] = [];
  messages.forEach((m, i) => {
    if (m.parent_tool_use_id) return;
    if (m.type === "assistant") {
      for (const b of contentBlocks(m.message))
        if (b.type === "tool_use" && b.name === "AskUserQuestion" && typeof b.id === "string") asks.set(b.id, b.input);
      return;
    }
    if (i <= after || m.type !== "user") return;
    if (isTypedReply(m)) {
      closing.push(i);
      return;
    }
    const answered = contentBlocks(m.message).some(
      (b) =>
        b.type === "tool_result" &&
        typeof b.tool_use_id === "string" &&
        asks.has(b.tool_use_id) &&
        menuAnswerKind(asks.get(b.tool_use_id), b) === "free-text"
    );
    if (answered) closing.push(i);
  });
  return closing;
}

/** `436`: the index of the newest marked question, open or not, else -1. */
export function newestQuestionIndex(messages: ManagerMessage[]): number {
  return messages.findLastIndex((m) => isMarkedQuestion(m));
}

/**
 * The index of the open marked question in one read: the newest marked question with nothing after it that
 * closes it (`closingIndexes`, `436`), else -1. Reports, channel lines and the manager's own status text in
 * between do not close it (`268`: the page pins it). A newer marked question replaces an older one. Over
 * several reads of one session the badge and the page go through `QuestionTracker` (`436` A2), which keeps a
 * question an older view of the transcript leaves out.
 */
export function openQuestionIndex(messages: ManagerMessage[]): number {
  const question = newestQuestionIndex(messages);
  return question >= 0 && closingIndexes(messages, question).length === 0 ? question : -1;
}

/** `436` A2: the open question a `QuestionTracker` remembers for one manager session. */
export interface RememberedQuestion {
  /** `messageId` of the marked question. */
  id: string;
  /** The marked question's entry as last read. */
  message: ManagerMessage;
  /** Its `timestamp` in ms, or null when it has none. */
  at: number | null;
}

/** `436` A2: what one read of a session's transcript showed, folded into the memory. */
export interface QuestionObservation {
  /** The open question after this read (from the read or remembered), or null. */
  question: RememberedQuestion | null;
  /** Its index in this read, or -1 when this read does not contain it (shown from memory). */
  inView: number;
  /** This read looks older than one seen before (its newest entry is older, or it is empty). */
  olderView: boolean;
}

/**
 * `436` A2: the one open-question memory per manager session, shared by the rail badge and the page
 * (`createQuestionMemory`, `manager-question-memory.ts`). Keys are manager keys.
 */
export interface QuestionTracker {
  observe(key: string, sessionId: string, messages: ManagerMessage[]): QuestionObservation;
  /** The open question remembered for `key` in `sessionId`, without a new read. */
  open(key: string, sessionId: string): RememberedQuestion | null;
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
  const question = openQuestionIndex(messages);
  const approval = pendingApproval(messages) !== null;
  return {
    openQuestion: question >= 0,
    questionId: question >= 0 ? messageId(messages[question], question) : null,
    lastMessageId: lastText < 0 ? null : messageId(messages[lastText], lastText),
    approvalPending: approval,
    approvalId: approval ? (pendingToolUses(messages)[0]?.id ?? null) : null,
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
  /**
   * `436` A2: main's open-question memory, shared with the page. Each transcript read is folded into it, and the
   * badge shows its open question (also on a cached read). Omitted, the badge judges each read alone.
   */
  questions?: QuestionTracker;
  /**
   * `448`: a manager's ongoing workers whose pane passes the live-pane check, from this snapshot's pane list. Injected
   * by main (`manager-blocked-workers.ts`), since this module must not import the worker-conversation module (a
   * cycle). Omitted, or throwing, every manager has none.
   */
  workersOf?: (key: string, panes: HerdrPane[]) => ManagerLiveWorker[];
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
  /** `435`: the project's lone-task scopes that record a manager. */
  scopes: LoneTaskScope[];
}

function epicsOf(root: string): ProjectEpics {
  return {
    root,
    epics: listEpics(root).flatMap((slug) => {
      const state = safeState(root, slug);
      return state ? [{ slug, state }] : [];
    }),
    scopes: loneTaskScopesOf(root),
  };
}

// ── 435: lone-task scopes and non-epic managers ──────────────────────────────────────────────────

/** `435`: one lone-task scope (`task:<NNN>`) that records a manager, as its state file says. */
export interface LoneTaskScope {
  /** `task:<NNN>`, the number as the scope's folder writes it. */
  slug: string;
  number: string;
  /** The scope's task file name, or null when it records none. */
  task: string | null;
  managerName: string;
  /** The recorded manager session id, or null. */
  sessionId: string | null;
  /** When the manager was set (ISO), "" when unreadable. */
  setAt: string;
}

/** `435`: the lone-task scopes of `root` (a main checkout) that record a manager. Reads only; never throws. */
export function loneTaskScopesOf(root: string): LoneTaskScope[] {
  return listTaskScopes(root).flatMap((slug) => {
    const state = safeState(root, slug);
    const number = taskScopeNumber(state?.slug ?? slug);
    const manager = state?.manager;
    if (!state || !number || !manager || !manager.name) return [];
    return [
      {
        slug: state.slug,
        number,
        task: typeof state.task === "string" && state.task ? state.task : null,
        managerName: manager.name,
        sessionId: isValidSessionId(manager.session_id) ? manager.session_id : null,
        setAt: typeof manager.set_at === "string" ? manager.set_at : "",
      },
    ];
  });
}

/** `435`: latest first: the scope whose manager was set most recently, then the higher number. */
function byLatest(a: LoneTaskScope, b: LoneTaskScope): number {
  const at = (s: LoneTaskScope) => {
    const t = Date.parse(s.setAt);
    return Number.isNaN(t) ? -Infinity : t;
  };
  return at(b) - at(a) || Number(b.number) - Number(a.number);
}

/** `435`: a lone-task scope of a session manager, and whether it matched the pane by session id (else by title). */
export type MatchedScope = LoneTaskScope & { byId: boolean };

/** `435`: a live non-epic manager: a pane no epic took, identified by its Claude session. */
export interface SessionMatch {
  root: string;
  sessionId: string;
  pane: HerdrPane;
  /** Its lone-task scopes, latest first; empty for a manager with no task (the stored role made it one). */
  scopes: MatchedScope[];
  /** The session's own stored name record (its git root's `.claude`, then the main checkout's), or null. */
  stored: StoredSessionName | null;
  /** Any of its scopes matched only by title. */
  rerunSetManager: boolean;
}

/** `435`: the session's stored name record, from each `.claude` folder in turn; null when none records it. */
export function storedNameRecord(dirs: string[], sessionId: string): StoredSessionName | null {
  for (const dir of [...new Set(dirs.filter(Boolean))]) {
    try {
      const found = storedSessionName(path.join(dir, ".claude"), sessionId);
      if (found) return found;
    } catch {
      // unreadable: try the next folder
    }
  }
  return null;
}

/**
 * `435`: the non-epic managers among one checkout's panes, after the epic join took `used`. A pane with a session id
 * is one when a lone-task scope records its session id, when its title equals a lone-task scope's manager name and
 * that scope's recorded session is not live in this checkout (the title fallback, as for an epic), or when the
 * session's stored name record has the role manager. A scope whose recorded session is a pane an epic took is that
 * epic's manager's, and shown only there. One entry per pane, gathering all its scopes.
 */
function sessionMatches(project: ProjectEpics, here: HerdrPane[], used: Set<string>): SessionMatch[] {
  const remaining = here.filter((p) => p.sessionId !== null && !used.has(p.paneId));
  const scopesOf = new Map<string, MatchedScope[]>();
  const add = (pane: HerdrPane, scope: LoneTaskScope, byId: boolean) => {
    const list = scopesOf.get(pane.paneId) ?? [];
    list.push({ ...scope, byId });
    scopesOf.set(pane.paneId, list);
  };
  const idMatched = new Set<string>();
  for (const scope of project.scopes) {
    const owner = scope.sessionId ? here.find((p) => p.sessionId === scope.sessionId) : undefined;
    if (!owner) continue;
    idMatched.add(scope.slug);
    if (!used.has(owner.paneId)) add(owner, scope, true);
  }
  for (const scope of project.scopes) {
    if (idMatched.has(scope.slug)) continue;
    const pane = remaining.find((p) => p.title === scope.managerName);
    if (pane) add(pane, scope, false);
  }
  const out: SessionMatch[] = [];
  for (const pane of remaining) {
    const sessionId = pane.sessionId as string;
    const scopes = (scopesOf.get(pane.paneId) ?? []).sort(byLatest);
    const git = gitRootOf(pane.cwd);
    const stored = storedNameRecord([git ?? "", project.root], sessionId);
    if (scopes.length === 0 && stored?.role !== "manager") continue;
    out.push({
      root: project.root,
      sessionId,
      pane,
      scopes,
      stored,
      rerunSetManager: scopes.some((s) => !s.byId),
    });
  }
  return out;
}

/** `435`: the name a session manager is shown under: stored name, else a recorded manager name, else the pane title. */
export function sessionManagerName(
  stored: StoredSessionName | null,
  scopes: LoneTaskScope[],
  title: string | null,
  sessionId: string
): string {
  return stored?.name || scopes[0]?.managerName || title?.trim() || sessionId.slice(0, 8);
}

/** A name generated from a session id (`maestro-mgr-<id8>`, or a worker's `maestro-<id8>`): the id part. */
const GENERATED_NAME = /^maestro-(?:mgr-)?([0-9a-f]{8})$/i;

/** `448`: whether `name` is one generated from a session id (`GENERATED_NAME`), not one a person gave. */
export function isGeneratedName(name: string): boolean {
  return GENERATED_NAME.test(name);
}

/**
 * `448`: a session manager's rectangle text: its name, or, for a generated name with a lone task, the latest task's
 * title. The task number is shown beside it (`ManagerAvatar.taskNumber`).
 */
export function sessionManagerDisplayName(name: string, tasks: ManagerTaskRef[]): string {
  return tasks[0] && isGeneratedName(name) ? tasks[0].title : name;
}

/**
 * `435`: a session manager's avatar text: the latest task's number; with no task, initials from its name, and for a
 * generated name the id part's first two characters (two generated names share the `maestro-mgr` letters).
 */
export function sessionManagerInitials(name: string, scopes: LoneTaskScope[]): string {
  if (scopes[0]) return scopes[0].number;
  const generated = GENERATED_NAME.exec(name);
  return generated ? (generated[1] as string).slice(0, 2).toUpperCase() : managerInitials(name);
}

/** `435`: a lone task's title: the task file's first `# ` heading, else the file name (unreadable or no heading). */
export function loneTaskTitle(root: string, task: string | null, slug: string): string {
  if (!task) return slug;
  if (path.basename(task) !== task || !task.endsWith(".md")) return task;
  try {
    const content = fs.readFileSync(path.join(tasksDirFor(root), task), "utf8");
    return /^#\s+(.+?)\s*$/m.exec(content)?.[1] ?? task;
  } catch {
    return task;
  }
}

/** `435`: the task references the rail and the page show, latest first. */
export function taskRefs(root: string, scopes: LoneTaskScope[]): ManagerTaskRef[] {
  return scopes.map((s) => ({ number: s.number, task: s.task, title: loneTaskTitle(root, s.task, s.slug) }));
}

interface Match {
  root: string;
  slug: string;
  pane: HerdrPane;
  rerunSetManager: boolean;
}

/** One checkout's join: the epics first (ids, then the title fallback), then `435`'s non-epic managers. */
function joinProject(project: ProjectEpics, here: HerdrPane[]): { epics: Match[]; sessions: SessionMatch[] } {
  const used = new Set<string>();
  const matched = new Set<string>();
  const epics: Match[] = [];
  for (const { slug, state } of project.epics) {
    const id = state.manager?.session_id;
    const pane = id ? here.find((p) => p.sessionId === id && !used.has(p.paneId)) : undefined;
    if (!pane) continue;
    used.add(pane.paneId);
    matched.add(slug);
    epics.push({ root: project.root, slug, pane, rerunSetManager: false });
  }
  for (const { slug, state } of project.epics) {
    const name = state.manager?.name;
    if (matched.has(slug) || !name) continue;
    const pane = here.find((p) => p.title === name && !used.has(p.paneId));
    if (!pane) continue;
    used.add(pane.paneId);
    epics.push({
      root: project.root,
      slug,
      pane,
      rerunSetManager: pane.sessionId !== null && pane.sessionId !== (state.manager?.session_id ?? null),
    });
  }
  return { epics, sessions: sessionMatches(project, here, used) };
}

/** The pane-to-manager join, per main checkout. */
function joinAll(panes: HerdrPane[]): { epics: Match[]; sessions: SessionMatch[] } {
  const byRoot = new Map<string, HerdrPane[]>();
  for (const pane of panes) {
    const git = gitRootOf(pane.cwd);
    if (!git) continue;
    const root = mainCheckoutRoot(git);
    byRoot.set(root, [...(byRoot.get(root) ?? []), pane]);
  }
  const epics: Match[] = [];
  const sessions: SessionMatch[] = [];
  for (const [root, here] of byRoot) {
    const joined = joinProject(epicsOf(root), here);
    epics.push(...joined.epics);
    sessions.push(...joined.sessions);
  }
  return { epics, sessions };
}

/** One checkout's join over the panes of that checkout only (`projectRoot` is a main checkout). */
export function joinCheckout(panes: HerdrPane[], projectRoot: string): { epics: Match[]; sessions: SessionMatch[] } {
  const here = panes.filter((p) => {
    const git = gitRootOf(p.cwd);
    return git !== null && mainCheckoutRoot(git) === projectRoot;
  });
  return joinProject(epicsOf(projectRoot), here);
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
  const match = joinCheckout(panes, projectRoot).epics.find((m) => m.slug === slug);
  return match ? { projectRoot, slug, pane: match.pane } : null;
}

/**
 * `435`: the live non-epic manager running as `sessionId` in `projectRoot`, by the same join the rail uses (so a
 * session an epic took is not one). Null when none is.
 */
export function findLiveSessionManager(
  panes: HerdrPane[],
  projectRoot: string,
  sessionId: string
): SessionMatch | null {
  return joinCheckout(panes, projectRoot).sessions.find((s) => s.sessionId === sessionId) ?? null;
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

async function factsFor(
  match: { root: string; pane: HerdrPane },
  key: string,
  opts: SnapshotOptions,
  now: number
): Promise<TranscriptFacts> {
  const { pane } = match;
  const none: TranscriptFacts = {
    openQuestion: false,
    questionId: null,
    lastMessageId: null,
    approvalPending: false,
    approvalId: null,
  };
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
  opts.questions?.observe(key, pane.sessionId, messages);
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
  const joined = panes ? joinAll(panes) : { epics: [], sessions: [] };
  const liveWorkers = (key: string): ManagerLiveWorker[] => {
    if (!panes || !opts.workersOf) return [];
    try {
      return opts.workersOf(key, panes);
    } catch {
      return [];
    }
  };
  const live = async (
    match: { root: string; pane: HerdrPane; rerunSetManager: boolean },
    key: string,
    who: Pick<ManagerAvatar, "kind" | "slug" | "sessionName" | "tasks" | "initials" | "displayName" | "taskNumber">
  ) => {
    const facts = await factsFor(match, key, opts, now);
    const state = stateOf(match.pane.agentStatus);
    // `436` A2: with the shared memory, the badge's open question is the memory's (the page shows the same one).
    const sessionId = match.pane.sessionId;
    const remembered = opts.questions && sessionId !== null ? opts.questions.open(key, sessionId) : null;
    const openQuestion = opts.questions ? remembered !== null : facts.openQuestion;
    const questionId = opts.questions ? (remembered?.id ?? null) : facts.questionId;
    // `445`: an approval menu opens under herdr's `idle` or `done`, never `blocked` (recorded); the rail reads no
    // screen, so it goes by the pending marked approval question in the transcript.
    const status = match.pane.agentStatus;
    const approvalWaits = facts.approvalPending && status !== null && WAITING_STATUSES.includes(status);
    const needsYou = state === "blocked" || openQuestion || approvalWaits;
    const seenId = opts.seen[key]?.lastMessageId ?? null;
    const workers = liveWorkers(key);
    avatars.push({
      key,
      ...who,
      projectName: path.basename(match.root),
      projectRoot: match.root,
      paneId: match.pane.paneId,
      color: managerColor(key),
      state,
      needsYou,
      approvalPending: facts.approvalPending,
      unread: !needsYou && facts.lastMessageId !== null && facts.lastMessageId !== seenId,
      rerunSetManager: match.rerunSetManager,
      questionId,
      approvalId: approvalWaits ? facts.approvalId : null,
      workers,
      blockedWorkers: workers.filter((w) => w.state === "blocked").length,
    });
  };
  for (const match of joined.epics) {
    await live(match, managerKey(match.root, match.slug), {
      kind: "epic",
      slug: match.slug,
      sessionName: null,
      tasks: [],
      initials: managerInitials(match.slug),
      displayName: match.slug,
      taskNumber: null,
    });
  }
  for (const match of joined.sessions) {
    const key = sessionManagerKey(match.root, match.sessionId);
    const name = sessionManagerName(match.stored, match.scopes, match.pane.title, match.sessionId);
    const tasks = taskRefs(match.root, match.scopes);
    await live(match, key, {
      kind: "session",
      slug: `${SESSION_KEY_PREFIX}${match.sessionId}`,
      sessionName: name,
      tasks,
      initials: sessionManagerInitials(name, match.scopes),
      displayName: sessionManagerDisplayName(name, tasks),
      taskNumber: tasks[0]?.number ?? null,
    });
  }
  // Per project: epics first, then session managers; each by slug, session managers by name.
  const order = (a: ManagerAvatar) => (a.kind === "epic" ? a.slug : (a.sessionName ?? a.slug));
  avatars.sort(
    (a, b) =>
      a.projectName.localeCompare(b.projectName) ||
      (a.kind === b.kind ? 0 : a.kind === "epic" ? -1 : 1) ||
      order(a).localeCompare(order(b)) ||
      a.key.localeCompare(b.key)
  );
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
