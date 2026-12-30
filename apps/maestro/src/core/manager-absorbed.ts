// `441`: the user's own messages that the manager absorbed mid-turn, shown on the manager page as ordinary `user` rows.
//
// Claude Code records a message typed while the manager works, and read by the model during its turn, as an
// `attachment` entry of type `queued_command` in the session's transcript (recorded on a live host, 2026-12-29:
// .claude/maestro-tasks/notes/441-human-mid-turn-message.md). The SDK's conversation reader (`getSessionMessages`,
// 0.3.241) returns only user, assistant and system entries and has no option for attachments (checked in its
// `sdk.d.ts`: `GetSessionMessagesOptions` is dir, limit, offset, includeSystemMessages and an alpha sessionStore),
// so these rows come from the same session's transcript file, read again read-only: `readTranscriptEntries` in
// agent-sdk.ts hands over the file's entries as the SDK itself finds and parses them (no second file lookup here,
// nothing stored by the app).
//
// DISPLAY ONLY. A row from here is never evidence of an answer or an approval: the question memory, the reply, pick
// and menu rules and every approval read the SDK reader's messages, never these rows (`loadManagerPage`).
//
// Who wrote it is decided by the entry's structure alone (`humanQueuedPrompt`), failing closed; its text never
// decides. Where it shows is decided by the parentUuid chain (`absorbedRows`), never by its time (the time is
// when it was queued, earlier than the entry before it).

import type { ManagerMessage } from "./managers.js";

/** One absorbed message of the user's, as `humanQueuedPrompt` accepted it. */
export interface HumanQueuedPrompt {
  /** The prompt as typed, trimmed (never empty). */
  text: string;
  /** When it was queued (the entry's ISO `timestamp`, else the attachment's), or null when neither parses. */
  at: string | null;
}

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function isoTime(value: unknown): string | null {
  return typeof value === "string" && value !== "" && !Number.isNaN(Date.parse(value)) ? value : null;
}

/** A prompt of the expected shape: a string, or a non-empty list of text blocks only. Anything else is null. */
function promptText(prompt: unknown): string | null {
  if (typeof prompt === "string") return prompt;
  if (!Array.isArray(prompt) || prompt.length === 0) return null;
  const parts: string[] = [];
  for (const block of prompt) {
    const b = record(block);
    if (!b || b.type !== "text" || typeof b.text !== "string") return null;
    parts.push(b.text);
  }
  return parts.join("\n");
}

/**
 * The authorship rule (fail closed). A transcript entry is a message the user typed, absorbed mid-turn, only when
 * ALL hold:
 * - `type` is `attachment` with a non-empty string `uuid`, `isSidechain` is exactly `false`, it is not
 *   `isMeta` and has no `teamName` (the SDK reader drops meta, side-chain and team entries too);
 * - its `attachment` has `type` `queued_command`, `commandMode` `prompt`, is not `isMeta`, and its
 *   `origin` is an object whose `kind` is exactly `human`;
 * - `humanTurn` is `true` or absent; `false` or any other value refuses it;
 * - its `prompt` is a string or a list of text blocks only, non-empty once trimmed.
 *
 * Refused, whatever the text says: a channel event (`origin.kind` `channel`, meta), another session's or an
 * agent's message (`peer`), a missing or unknown origin, a task notification, any other attachment, a prompt
 * holding an image or any other block.
 *
 * `humanTurn`, from the evidence: the one recorded human message carries `humanTurn: true`; the recorded channel
 * and peer attachments (notes/436-samples.json) carry none, and their origin refuses them already. The CLI itself
 * counts `queued_command` with `origin.kind === "human"` as a human turn (notes/414-mid-turn-transcript.md), so
 * the flag is read as the CLI's own derived mark: absent (an older CLI, or an entry written without it) leaves the
 * origin to decide; an explicit `false` is the CLI saying it is not a human turn, so the entry is not shown.
 */
export function humanQueuedPrompt(entry: unknown): HumanQueuedPrompt | null {
  const e = record(entry);
  if (!e || e.type !== "attachment" || typeof e.uuid !== "string" || e.uuid === "") return null;
  if (e.isSidechain !== false || e.isMeta === true || e.teamName !== undefined) return null;
  const a = record(e.attachment);
  if (!a || a.type !== "queued_command" || a.commandMode !== "prompt" || a.isMeta === true) return null;
  const origin = record(a.origin);
  if (!origin || origin.kind !== "human") return null;
  if (a.humanTurn !== undefined && a.humanTurn !== true) return null;
  const text = promptText(a.prompt)?.trim() ?? "";
  if (text === "") return null;
  return { text, at: isoTime(e.timestamp) ?? isoTime(a.timestamp) };
}

/**
 * `442`: a queued prompt the session read mid-turn whose author is NOT proven to be the user, for a worker's tab, where
 * it shows with no author (never as the user's). Same entry shape as `humanQueuedPrompt` (an `attachment` with a
 * non-empty string `uuid`, `isSidechain` exactly `false`, not `isMeta`, no `teamName`; a `queued_command` in
 * `prompt` mode, not `isMeta`; a text-only, non-empty prompt), but refused by `humanQueuedPrompt`: another session's
 * message (`peer`, how a host worker gets the manager's `SendMessage`), a missing or unknown origin, `humanTurn` not
 * `true`. Left out: a meta entry (a channel event), and a subagent's hand-back (`origin.handback` `true`: the session's
 * own agent reporting, not a message to it).
 */
export function unclearQueuedPrompt(entry: unknown): HumanQueuedPrompt | null {
  if (humanQueuedPrompt(entry)) return null;
  const e = record(entry);
  if (!e || e.type !== "attachment" || typeof e.uuid !== "string" || e.uuid === "") return null;
  if (e.isSidechain !== false || e.isMeta === true || e.teamName !== undefined) return null;
  const a = record(e.attachment);
  if (!a || a.type !== "queued_command" || a.commandMode !== "prompt" || a.isMeta === true) return null;
  if (record(a.origin)?.handback === true) return null;
  const text = promptText(a.prompt)?.trim() ?? "";
  if (text === "") return null;
  return { text, at: isoTime(e.timestamp) ?? isoTime(a.timestamp) };
}

/** `442`: what a chain collects besides the user's proven messages. */
export interface ChainOptions {
  /** Also collect `unclearQueuedPrompt` entries (a worker's tab). The manager page leaves it off. */
  unclear?: boolean;
}

/** One accepted absorbed message with its place in the file. */
interface Candidate extends HumanQueuedPrompt {
  uuid: string;
  /** The queued command's id (`source_uuid`), when a string. */
  sourceUuid: string | null;
  /** Its position among the chain entries of the file. */
  order: number;
  /** `442`: accepted by `unclearQueuedPrompt`, not `humanQueuedPrompt`: its author is not proven. */
  unclear?: true;
}

/**
 * What the page needs from one transcript file: the parentUuid links of the chain entries (the types and the
 * string `uuid` the SDK's own parser keeps), the compaction boundaries, the newest main-chain entry, and the
 * accepted absorbed messages. Small on purpose: no message bodies are kept.
 */
export interface TranscriptChain {
  parents: Map<string, string | null>;
  boundaries: Set<string>;
  /** File position of the last compaction boundary, or -1. */
  lastBoundaryOrder: number;
  /** The last non-side-chain chain entry in file order, or null. */
  tipUuid: string | null;
  candidates: Candidate[];
}

const CHAIN_TYPES = new Set(["user", "assistant", "progress", "system", "attachment"]);

/** Builds a `TranscriptChain` from entries handed over one at a time, in file order. Never throws. */
export function chainCollector(opts: ChainOptions = {}): { add(entry: unknown): void; result(): TranscriptChain } {
  const chain: TranscriptChain = {
    parents: new Map(),
    boundaries: new Set(),
    lastBoundaryOrder: -1,
    tipUuid: null,
    candidates: [],
  };
  let order = 0;
  return {
    add(entry) {
      const e = record(entry);
      if (!e || typeof e.type !== "string" || !CHAIN_TYPES.has(e.type) || typeof e.uuid !== "string") return;
      const at = order++;
      chain.parents.set(e.uuid, typeof e.parentUuid === "string" ? e.parentUuid : null);
      if (e.type === "system" && e.subtype === "compact_boundary") {
        chain.boundaries.add(e.uuid);
        chain.lastBoundaryOrder = at;
      }
      if (e.isSidechain !== true) chain.tipUuid = e.uuid;
      const human = humanQueuedPrompt(e);
      const prompt = human ?? (opts.unclear ? unclearQueuedPrompt(e) : null);
      if (prompt) {
        const source = record(e.attachment)?.source_uuid;
        chain.candidates.push({
          ...prompt,
          uuid: e.uuid,
          sourceUuid: typeof source === "string" ? source : null,
          order: at,
          ...(human ? {} : { unclear: true as const }),
        });
      }
    },
    result: () => chain,
  };
}

/** The line back from `start` (itself first), stopping after a compaction boundary, a missing parent or a cycle. */
function lineOf(chain: TranscriptChain, start: string): string[] {
  const seen = new Set<string>();
  const line: string[] = [];
  let cur: string | null = start;
  while (cur !== null && !seen.has(cur) && chain.parents.has(cur)) {
    seen.add(cur);
    line.push(cur);
    if (chain.boundaries.has(cur)) break;
    cur = chain.parents.get(cur) ?? null;
  }
  return line;
}

/**
 * The nearest ancestor of `start` that the reader returned (its index in `index`) and how many steps back it is; null
 * when a compaction boundary, a missing parent or a cycle comes first. Stops at the first hit, so it stays short.
 */
function anchorOf(
  chain: TranscriptChain,
  start: string,
  index: Map<string, number>
): { index: number; depth: number } | null {
  const seen = new Set<string>([start]);
  let cur = chain.parents.get(start) ?? null;
  for (let depth = 1; cur !== null && !seen.has(cur) && chain.parents.has(cur); depth++) {
    const hit = index.get(cur);
    if (hit !== undefined) return { index: hit, depth };
    if (chain.boundaries.has(cur)) return null;
    seen.add(cur);
    cur = chain.parents.get(cur) ?? null;
  }
  return null;
}

/** One absorbed message to show: a `user` row placed right after `messages[afterIndex]`. */
export interface AbsorbedRow {
  afterIndex: number;
  /** The attachment entry's uuid (never a reader message's id). */
  id: string;
  text: string;
  at: string | null;
  /** `442`: its author is not proven (`unclearQueuedPrompt`): never shown as the user's. Only a worker's chain has one. */
  unclear?: true;
}

/**
 * The absorbed messages to show among `messages` (the SDK reader's view, unchanged), each placed after the reader
 * message it follows in the parentUuid chain.
 *
 * - **Branch.** Only entries on the branch the reader shows: the line back from its newest message the chain
 *   knows, extended to the file's newest main-chain entry when that entry descends from it (a message absorbed
 *   after the last shown row). A message on an abandoned branch is not shown.
 * - **Compaction.** The walk stops at a compaction boundary, and only messages written after the file's last
 *   boundary count, so nothing from before a compaction shows that the reader does not show (fewer, never more: a
 *   message inside a compaction's preserved segment may be left out).
 * - **Anchor.** The nearest ancestor the reader returned; none (a boundary or a gap first) and it is not shown.
 *   Several on one anchor keep their chain order.
 * - **Once.** A message whose queued command id (`source_uuid`) is itself a reader message is left out: the
 *   reader shows it already.
 *
 * `[]` for no chain (an unreadable, missing or empty file: the page shows what it shows today) or no messages.
 */
export function absorbedRows(messages: readonly ManagerMessage[], chain: TranscriptChain | null): AbsorbedRow[] {
  if (!chain || chain.candidates.length === 0 || messages.length === 0) return [];
  const index = new Map<string, number>();
  messages.forEach((m, i) => {
    if (typeof m.uuid === "string") index.set(m.uuid, i);
  });
  let last: string | null = null;
  for (let i = messages.length - 1; i >= 0 && last === null; i--) {
    const id = messages[i].uuid;
    if (typeof id === "string" && chain.parents.has(id)) last = id;
  }
  if (last === null) return [];
  const fromTip = chain.tipUuid ? new Set(lineOf(chain, chain.tipUuid)) : null;
  const branch = fromTip?.has(last) ? fromTip : new Set(lineOf(chain, last));
  const rows: (AbsorbedRow & { depth: number })[] = [];
  for (const c of chain.candidates) {
    if (c.order <= chain.lastBoundaryOrder || !branch.has(c.uuid)) continue;
    if (c.sourceUuid !== null && index.has(c.sourceUuid)) continue;
    const anchor = anchorOf(chain, c.uuid, index);
    if (anchor)
      rows.push({
        afterIndex: anchor.index,
        id: c.uuid,
        text: c.text,
        at: c.at,
        depth: anchor.depth,
        ...(c.unclear ? { unclear: true as const } : {}),
      });
  }
  rows.sort((a, b) => a.afterIndex - b.afterIndex || a.depth - b.depth);
  return rows.map(({ depth: _depth, ...row }) => row);
}

/** Reads one session's transcript chain, given the folder the session ran in; null when unreadable. Never throws. */
export type ReadTranscriptChain = (sessionId: string, dir: string) => Promise<TranscriptChain | null>;

/** Hands over a session's transcript entries in file order; false when unreadable (`readTranscriptEntries`). */
export type ReadTranscriptEntries = (
  sessionId: string,
  dir: string,
  onEntry: (entry: unknown) => void
) => Promise<boolean>;

/** A stamp that changes when the session's file changes (size and mtime), or null when unknown. */
export type TranscriptStamp = (sessionId: string, dir: string) => Promise<string | null>;

/** How many transcripts the chain reader keeps (one per recently shown manager session). */
export const CHAIN_CACHE_MAX = 8;

/**
 * The chain reader main hands the page: reads through `read`, and reuses a session's last chain while its file's
 * `stamp` is unchanged (the page reloads on every rail push, mostly with the file unchanged). An unknown stamp is
 * never cached. Any failure is null, never a throw.
 */
export function cachedChainReader(
  read: ReadTranscriptEntries,
  stamp: TranscriptStamp,
  opts: ChainOptions = {}
): ReadTranscriptChain {
  const cache = new Map<string, { stamp: string; chain: TranscriptChain }>();
  return async (sessionId, dir) => {
    try {
      const key = JSON.stringify([sessionId, dir]);
      const now = await stamp(sessionId, dir).catch(() => null);
      const hit = cache.get(key);
      if (now !== null && hit && hit.stamp === now) return hit.chain;
      const collect = chainCollector(opts);
      if (!(await read(sessionId, dir, (e) => collect.add(e)))) return null;
      const chain = collect.result();
      cache.delete(key);
      if (now !== null) {
        cache.set(key, { stamp: now, chain });
        for (const old of cache.keys()) {
          if (cache.size <= CHAIN_CACHE_MAX) break;
          cache.delete(old);
        }
      }
      return chain;
    } catch {
      return null;
    }
  };
}

/** One session's chain, tried in each folder in turn (the pane's cwd, then the main checkout); never throws. */
export async function readAbsorbedChain(
  read: ReadTranscriptChain,
  sessionId: string,
  dirs: string[]
): Promise<TranscriptChain | null> {
  for (const dir of [...new Set(dirs.filter(Boolean))]) {
    try {
      const chain = await read(sessionId, dir);
      if (chain && chain.parents.size > 0) return chain;
    } catch {
      // the next folder
    }
  }
  return null;
}

/**
 * `441`: main's trigger to reload an open page when a manager absorbs a message of the user's (herdr's status stays
 * `working`, so no event says so). Each `check` reads the given sessions' chains and answers the keys whose
 * newest accepted absorbed message changed since that key's last check. A key's first check, or a new session id,
 * only records; a key not passed is forgotten; an unreadable chain changes nothing.
 */
export function absorbedWatcher(read: ReadTranscriptChain): {
  check(targets: { key: string; sessionId: string; dirs: string[] }[]): Promise<string[]>;
} {
  const last = new Map<string, { sessionId: string; newest: string }>();
  return {
    async check(targets) {
      const changed: string[] = [];
      const keep = new Set(targets.map((t) => t.key));
      for (const k of [...last.keys()]) if (!keep.has(k)) last.delete(k);
      for (const t of targets) {
        const chain = await readAbsorbedChain(read, t.sessionId, t.dirs);
        if (!chain) continue;
        const newest = chain.candidates.at(-1)?.uuid ?? "";
        const before = last.get(t.key);
        last.set(t.key, { sessionId: t.sessionId, newest });
        if (before && before.sessionId === t.sessionId && before.newest !== newest && newest !== "")
          changed.push(t.key);
      }
      return changed;
    },
  };
}
