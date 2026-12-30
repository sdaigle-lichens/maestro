// Reading and live-tailing one session's <root>/.claude/maestro_sessions/<id>/log.jsonl (`443`: the chat view's
// Log tab; the session-log page and its multi-session tails are gone).
//
// The write side stays where it is: the hooks (maestro-session-log.js, maestro-subagent-log.js) append to this
// file from inside a Claude session. This module is strictly read-only, which is what keeps the append-only
// invariant safe under parallel subagents. The file is written by a session the app does not trust, so every
// read goes through the folder pinned by `inFolder` (no link at the folder or above it, up to the root) and
// `openCheckedFile` (`O_NOFOLLOW`, a regular file with one link), at most `SESSION_LOG_MAX_BYTES` at a time, and
// every line that is not a JSON object with a string `origin` is skipped.

import fs from "node:fs";
import path from "node:path";

import { openCheckedFile } from "./descriptor-check.js";
import { WorktreeLinkRefusal, inFolder } from "./no-follow-fs.js";
import { realPathOrResolved } from "./runtime-helpers.js";

import type { SessionLogEntry } from "./contracts.js";
export type { SessionLogEntry };

/** The most of a log read at once: the first read keeps the end of a bigger file, a later one re-reads from there. */
export const SESSION_LOG_MAX_BYTES = 8 * 1024 * 1024;
/** How often an open log is polled for appended lines. */
export const SESSION_LOG_POLL_MS = 1000;

/** Parse a JSONL string into SessionLogEntry[], skipping malformed lines. */
export function parseLogLines(raw: string): SessionLogEntry[] {
  return raw
    .split("\n")
    .filter(Boolean)
    .map((l) => {
      try {
        return JSON.parse(l) as SessionLogEntry;
      } catch {
        return null;
      }
    })
    .filter(
      (e): e is SessionLogEntry => !!e && typeof e === "object" && !Array.isArray(e) && typeof e.origin === "string"
    );
}

/**
 * Unique project roots, keeping the first spelling of each. Two entries are the same project when
 * they resolve to the same real path (trailing slash, symlink, current project also listed among
 * the recents). A root that cannot be resolved (missing directory) falls back to its normalised
 * path, so it still dedupes against an identical spelling.
 */
export function dedupeProjectRoots(roots: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const root of roots) {
    const canonical = realPathOrResolved(root);
    if (seen.has(canonical)) continue;
    seen.add(canonical);
    out.push(root);
  }
  return out;
}

/**
 * Where one session's log is: `root` is the checkout (main or a worktree) whose `.claude` holds the session
 * folder `dir`, and no link is followed from `root` down to the file.
 */
export interface SessionLogLocation {
  sessionId: string;
  root: string;
  dir: string;
}

/** What one read of a log gave. */
export type SessionLogRead =
  | {
      ok: true;
      /** The complete lines read (a trailing partial line is left for the next read). */
      text: string;
      /** The file offset just after `text`. */
      end: number;
      size: number;
      /** The file's identity, to tell a replaced file from a grown one. */
      id: string;
      /** The read started past the file's start (its first, partial line already dropped). */
      cut: boolean;
    }
  | { ok: false; reason: "missing" | "refused" };

function readRange(fd: number, start: number, length: number): Buffer {
  const buf = Buffer.alloc(length);
  let read = 0;
  while (read < length) {
    const n = fs.readSync(fd, buf, read, length - read, start + read);
    if (n <= 0) break;
    read += n;
  }
  return buf.subarray(0, read);
}

/**
 * Read `log.jsonl` of `loc` from `from` (null: the end of the file, at most `maxBytes` back), up to the last
 * complete line and at most `maxBytes`. Never throws. `missing`: no such file or folder; `refused`: a link, a
 * hard link or not a regular file on the way.
 */
export function readSessionLog(
  loc: SessionLogLocation,
  from: number | null,
  maxBytes: number = SESSION_LOG_MAX_BYTES
): SessionLogRead {
  try {
    if (!fs.lstatSync(loc.dir, { throwIfNoEntry: false })) return { ok: false, reason: "missing" };
    return inFolder(loc.root, loc.dir, (at, recheck): SessionLogRead => {
      const opened = openCheckedFile(at("log.jsonl"));
      if (!opened.ok) {
        const code = opened.refused === "open" ? (opened.error as NodeJS.ErrnoException)?.code : null;
        return { ok: false, reason: opened.refused === "open" && code !== "ELOOP" ? "missing" : "refused" };
      }
      try {
        const size = opened.stat.size;
        const start = from === null ? Math.max(0, size - maxBytes) : Math.min(from, size);
        const buf = readRange(opened.fd, start, Math.min(size - start, maxBytes));
        recheck();
        let skip = 0;
        if (from === null && start > 0) {
          const nl = buf.indexOf(0x0a);
          skip = nl < 0 ? buf.length : nl + 1;
        }
        const last = buf.lastIndexOf(0x0a);
        const take = last < skip ? skip : last + 1;
        return {
          ok: true,
          text: buf.subarray(skip, take).toString("utf8"),
          end: start + take,
          size,
          id: `${opened.stat.dev}:${opened.stat.ino}`,
          cut: start > 0 && from === null,
        };
      } finally {
        fs.closeSync(opened.fd);
      }
    });
  } catch (err) {
    return { ok: false, reason: err instanceof WorktreeLinkRefusal ? "refused" : "missing" };
  }
}

/** Why an open log shows no entries: none located (`no-session`), no file yet or any more, or refused. */
export type SessionLogGoneReason = "no-session" | "missing" | "refused";

export interface SessionLogTailEvents {
  /** The whole log as of now (its end when it is bigger than the cap): on open, and whenever it is replaced. */
  init: (entries: SessionLogEntry[], truncated: boolean) => void;
  /** Lines appended since the last event. */
  entries: (entries: SessionLogEntry[]) => void;
  /** The log cannot be shown now; polling goes on, and an `init` follows when it can. */
  gone: (reason: SessionLogGoneReason) => void;
}

export interface SessionLogTailOptions {
  intervalMs?: number;
  maxBytes?: number;
  /** Re-locate the log every this many polls (and at once when it goes missing). */
  relocateEvery?: number;
}

/**
 * Tail one session's log: `locate` answers where it is now (null: no session to show), re-asked every
 * `relocateEvery` polls and whenever the file is gone, so a manager's `/clear` (a new session id) moves the tail.
 * Only complete lines are emitted. A file that shrank, was replaced or grew by more than `maxBytes` between polls
 * is read again from its end (`init`). Returns the stop function. Never throws into the caller.
 */
export function tailSessionLogFile(
  locate: () => SessionLogLocation | null,
  events: SessionLogTailEvents,
  options: SessionLogTailOptions = {}
): () => void {
  const intervalMs = options.intervalMs ?? SESSION_LOG_POLL_MS;
  const maxBytes = options.maxBytes ?? SESSION_LOG_MAX_BYTES;
  const relocateEvery = Math.max(1, options.relocateEvery ?? 5);
  let loc: SessionLogLocation | null = null;
  let polls = 0;
  let state: { key: string; id: string; end: number } | null = null;
  let gone: SessionLogGoneReason | null = null;
  let stopped = false;

  const markGone = (reason: SessionLogGoneReason): void => {
    state = null;
    if (gone === reason) return;
    gone = reason;
    events.gone(reason);
  };

  const keyOf = (l: SessionLogLocation): string => `${l.root}\0${l.dir}`;

  const poll = (): void => {
    if (stopped) return;
    try {
      if (!loc || polls % relocateEvery === 0 || state === null) loc = locate();
      polls++;
      if (!loc) return markGone("no-session");
      const key = keyOf(loc);
      if (state && state.key === key) {
        const next = readSessionLog(loc, state.end, maxBytes);
        if (!next.ok) return markGone(next.reason);
        if (next.id === state.id && next.size >= state.end && next.size - state.end <= maxBytes) {
          if (next.end > state.end) {
            state.end = next.end;
            const appended = parseLogLines(next.text);
            if (appended.length > 0) events.entries(appended);
          }
          return;
        }
      }
      const first = readSessionLog(loc, null, maxBytes);
      if (!first.ok) return markGone(first.reason);
      state = { key, id: first.id, end: first.end };
      gone = null;
      events.init(parseLogLines(first.text), first.cut);
    } catch {
      // A poll that failed: the next one tries again.
    }
  };

  poll();
  const timer = setInterval(poll, intervalMs);
  return () => {
    stopped = true;
    clearInterval(timer);
  };
}

/** The checkout root whose `.claude/maestro_sessions/<id>` is `dir`. */
export function sessionDirRoot(dir: string): string {
  return path.dirname(path.dirname(path.dirname(dir)));
}
