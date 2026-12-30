// `451`: the one way a session's `session.json` is changed, and the strict read of it.
//
// Several writers change one session's state at once: the stop hook, the start hook, the next-action hook, the
// hand-back gate, the orchestrator's `maestro-task-status.cjs` commands and `maestro-set-session-workflow.cjs`.
// Before `451` each read the file, changed its copy and renamed a fixed `session.json.tmp` over it, so two at once
// could rename each other's half-written temp file or drop each other's change. Now every write goes through
// `updateSessionState`:
//
//  - a short lock folder next to the file (`session.json.lock`, `dir-lock.ts`), held only for the read, the change
//    and the write, never across git, a log or lane scan, or a prompt. Only a dead holder's lock is broken: a live one
//    keeps it however long it holds (the bind's folder copy included); a lock with no readable owner is broken after
//    `SESSION_LOCK_STALE_MS`. The wait is bounded by `SESSION_LOCK_WAIT_MS`, far below the 60 s hook timeout, and a
//    waiter that times out writes nothing (`DirLockBusyError`) rather than take the lock;
//  - a fresh read inside the lock, and the caller's change applied to that fresh state. A caller that computed its
//    state earlier (outside the lock) writes through `writeSessionChange`, which applies only what it changed
//    (`mergeSettledWrite`);
//  - a temp name unique to each write, renamed over the file (`replaceFileNoFollow`), all no-follow below `root`;
//  - no folder is ever created: a session folder the sweep deleted makes the write fail (`ENOENT`), never come back;
//  - a file that is there but does not parse is never read as an empty session: the change is not applied and
//    `SessionStateUnreadableError` is thrown, so the file stays byte-identical. Hooks catch it and fail open; the
//    commands that read the file report it (`unreadableSessionMessage`) and exit non-zero;
//  - a write that races `bindSessionToWorktree` (the session's state moving into a worktree) follows the move: once
//    the lock is held, the path is resolved again through the `worktree.json` pointer, and a moved state is written
//    where it now lives. The bind holds the source folder's lock while it copies and leaves the pointer.
//
// `fs`/`path`/`os`/`crypto` only, so the hook bundle (`maestro-session.cjs`) carries it without `node:sqlite`.

import fs from "node:fs";
import path from "node:path";
import type { MaestroSession } from "./types.js";
import { acquireDirLock } from "./dir-lock.js";
import { errCode, readFileNoFollow, replaceFileNoFollow } from "./no-follow-fs.js";
import { SESSIONS_DIR_NAME, SESSION_STATE_NAME, sessionPathsFor } from "./session-paths.js";

/** The lock folder next to a session's `session.json`. Never copied by a state move. */
export const SESSION_STATE_LOCK_NAME = `${SESSION_STATE_NAME}.lock`;
/** How long a writer waits for another writer's lock before giving up (nothing is written then). */
export const SESSION_LOCK_WAIT_MS = 5000;
/** A lock with no readable owner (its holder died before writing it) older than this is broken. A live holder's never is. */
export const SESSION_LOCK_STALE_MS = 3000;

type State = Record<string, unknown>;

/** The file is there but does not parse as a JSON object: nothing recorded in it can be trusted. */
export class SessionStateUnreadableError extends Error {
  readonly file: string;
  constructor(file: string) {
    super(unreadableSessionMessage(file));
    this.name = "SessionStateUnreadableError";
    this.file = file;
  }
}

/** Is `err` a `SessionStateUnreadableError`? By name, so it holds across bundle copies. */
export function isSessionStateUnreadable(err: unknown): err is SessionStateUnreadableError {
  return !!err && typeof err === "object" && (err as Error).name === "SessionStateUnreadableError";
}

/** The text a command prints for an unreadable session state file (its own prefix goes in front). */
export function unreadableSessionMessage(file: string): string {
  return (
    `the session state file ${file} is unreadable: it is there but is not a valid JSON object. ` +
    "Nothing recorded in it (active task, plan, launch settings) can be trusted until it is repaired by hand. " +
    "Nothing was written and the file was left as it is."
  );
}

/** The parsed state in `text` (the contents of `file`), or `SessionStateUnreadableError`. */
export function parseSessionText(file: string, text: string): State {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new SessionStateUnreadableError(file);
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new SessionStateUnreadableError(file);
  return parsed as State;
}

/**
 * The state in `file`, read strictly: `null` when the file (or its folder) is missing, the parsed object when it
 * reads, and `SessionStateUnreadableError` when it is there but does not parse. For the commands that must never
 * read a broken file as an empty session (`451`).
 */
export function readSessionStrict(file: string | null | undefined): State | null {
  if (!file) return null;
  let text: string;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch (err) {
    if (errCode(err) === "ENOENT" || errCode(err) === "ENOTDIR") return null;
    throw err;
  }
  return parseSessionText(file, text);
}

export interface SessionUpdateOptions {
  /** The folder every act stays inside, no-follow (default: the session folder itself). */
  root?: string;
  /** Follow a move of the state into a worktree that happened before the lock was taken (default true). */
  redirect?: boolean;
}

/** The fresh state (`{}` when the file is missing, `existed` false) to the change; `null`/`undefined` writes nothing. */
export type SessionChange = (fresh: State, existed: boolean) => State | null | undefined;

export interface SessionUpdateResult {
  /** Whether the file was written. */
  written: boolean;
  /** The file that was read (and written): the given one, or where a move took it. */
  file: string;
  /** The state now on disk: the written one, or the fresh read when nothing was written (null: missing). */
  state: State | null;
}

/** Where a session state file now lives when a `worktree.json` pointer moved it, or null. */
function movedTo(file: string): string | null {
  if (path.basename(file) !== SESSION_STATE_NAME) return null;
  const dir = path.dirname(file);
  const sessions = path.dirname(dir);
  if (path.basename(sessions) !== SESSIONS_DIR_NAME) return null;
  const paths = sessionPathsFor(path.dirname(sessions), path.basename(dir));
  if (!paths) return null;
  const now = path.resolve(paths.state);
  return now === file ? null : now;
}

function lockOptions(file: string) {
  return { waitMs: SESSION_LOCK_WAIT_MS, staleMs: SESSION_LOCK_STALE_MS, what: `the session state ${file}` };
}

/**
 * Change `file` under its lock: read it fresh, pass it to `change`, write what `change` returns (see the header).
 * Throws `SessionStateUnreadableError` (nothing written), `DirLockBusyError` (nothing written), `ENOENT` when the
 * session folder is gone (nothing created), or a link refusal.
 */
export function updateSessionState(
  file: string,
  change: SessionChange,
  opts: SessionUpdateOptions = {}
): SessionUpdateResult {
  let target = path.resolve(file);
  for (let hop = 0; ; hop++) {
    const dir = path.dirname(target);
    const root = opts.root ?? dir;
    const held = acquireDirLock(root, path.join(dir, SESSION_STATE_LOCK_NAME), lockOptions(target));
    let next: string | null = null;
    try {
      if (opts.redirect !== false && hop < 3) next = movedTo(target);
      if (!next) {
        const text = readFileNoFollow(root, target);
        const fresh = text === null ? null : parseSessionText(target, text);
        const out = change(fresh ? { ...fresh } : {}, fresh !== null);
        if (!out) return { written: false, file: target, state: fresh };
        replaceFileNoFollow(root, target, JSON.stringify(out, null, 2));
        return { written: true, file: target, state: out };
      }
    } finally {
      held.release();
    }
    target = next;
  }
}

/**
 * Run `fn` holding the lock of the session folder `dir` (below `root`): for `bindSessionToWorktree`, which copies
 * the whole folder and leaves the pointer, so no write lands in the copy's source after it was read.
 */
export function withSessionStateLock<T>(dir: string, root: string, fn: () => T): T {
  const lock = path.join(dir, SESSION_STATE_LOCK_NAME);
  const held = acquireDirLock(root, lock, lockOptions(path.join(dir, SESSION_STATE_NAME)));
  try {
    return fn();
  } finally {
    held.release();
  }
}

/**
 * Write a state computed earlier (from `before`, read outside the lock) as only what changed from `before` to
 * `after`, applied to the fresh state under the lock (`mergeSettledWrite`). Nothing changed: nothing is written.
 */
export function writeSessionChange(
  file: string,
  before: object,
  after: object,
  settledAgents: string[] = [],
  opts: SessionUpdateOptions = {}
): SessionUpdateResult {
  if (same(before, after)) return { written: false, file: path.resolve(file), state: null };
  return updateSessionState(
    file,
    (fresh) =>
      mergeSettledWrite(
        fresh as unknown as MaestroSession,
        before as MaestroSession,
        after as MaestroSession,
        settledAgents
      ) as unknown as State,
    opts
  );
}

// ── the merge (`348`, generalized in `451`) ──────────────────────────────────────────────────────────────

const MAP_KEYS = new Set(["settled_runs", "pending_interim", "resume_deliveries", "path_deliveries", "payload_rounds"]);
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const isMap = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** Two arrays whose items line up one for one by their `label` (a plan's steps). */
function sameLabels(x: unknown[], y: unknown[]): boolean {
  return (
    x.length === y.length &&
    x.every((item, i) => isMap(item) && isMap(y[i]) && "label" in item && same(item.label, (y[i] as State).label))
  );
}

/**
 * Three-way merge of one value: what changed from `before` to `after` applied to `fresh`. Objects merge per key; an
 * array of labelled items (a plan's steps) merges per item while the labels line up in all three; anything else
 * is `after`'s whole. `undefined` means the key was removed.
 */
function merge3(fresh: unknown, before: unknown, after: unknown): unknown {
  if (same(before, after)) return fresh;
  if (after === undefined) return undefined;
  if (isMap(fresh) && isMap(before) && isMap(after)) {
    const out: State = { ...fresh };
    for (const k of new Set([...Object.keys(before), ...Object.keys(after)])) {
      if (same(before[k], after[k])) continue;
      const v = merge3(fresh[k], before[k], after[k]);
      if (v === undefined) delete out[k];
      else out[k] = v;
    }
    return out;
  }
  if (
    Array.isArray(fresh) &&
    Array.isArray(before) &&
    Array.isArray(after) &&
    sameLabels(before, after) &&
    sameLabels(before, fresh)
  ) {
    return fresh.map((item, i) => merge3(item, before[i], after[i]));
  }
  return after;
}

/**
 * What a writer writes back after computing its state from an earlier read (`before`), merged onto a FRESH read of
 * session.json (`348` cold review; every such writer since `451`). `after` is what it computed, `settledAgents` the
 * ids it settled (the next-action hook). Only what the writer changed is applied, per entry: a map key
 * (`settled_runs`, `pending_interim`, `resume_deliveries`, `path_deliveries`, `payload_rounds`) per agent key,
 * `handoff_issues` per record (so clearing them removes only the ones `before` held), any other object per key (a
 * plan's steps per step while the labels line up), anything else whole. So a write made in between by another
 * writer is kept. A record the stop hook wrote in between for a run this writer settled (its interim marker, its
 * issue) is dropped: this writer's judgement of that run replaces it.
 */
export function mergeSettledWrite(
  fresh: MaestroSession,
  before: MaestroSession,
  after: MaestroSession,
  settledAgents: string[]
): MaestroSession {
  const f = { ...(fresh as unknown as State) };
  const b = before as unknown as State;
  const a = after as unknown as State;
  const mine = new Set(settledAgents);
  if (isMap(f.pending_interim)) {
    const pi = { ...f.pending_interim };
    for (const id of mine) if (!(isMap(b.pending_interim) && id in b.pending_interim)) delete pi[id];
    f.pending_interim = pi;
  }
  if (Array.isArray(f.handoff_issues)) {
    const prior = new Set((Array.isArray(b.handoff_issues) ? b.handoff_issues : []).map((x) => JSON.stringify(x)));
    f.handoff_issues = f.handoff_issues.filter(
      (x: { agent_id?: string }) => !(x && x.agent_id && mine.has(x.agent_id) && !prior.has(JSON.stringify(x)))
    );
  }
  for (const k of new Set([...Object.keys(b), ...Object.keys(a)])) {
    if (same(b[k], a[k])) continue;
    if (MAP_KEYS.has(k) && (isMap(a[k]) || a[k] === undefined) && (isMap(b[k]) || b[k] === undefined)) {
      const bm = isMap(b[k]) ? b[k] : {};
      const am = isMap(a[k]) ? a[k] : {};
      const out: State = isMap(f[k]) ? { ...f[k] } : {};
      for (const sk of Object.keys(bm)) if (!(sk in am)) delete out[sk];
      for (const sk of Object.keys(am)) if (!same(bm[sk], am[sk])) out[sk] = am[sk];
      f[k] = out;
    } else if (k === "handoff_issues" && (Array.isArray(a[k]) || a[k] === undefined)) {
      const bl = (Array.isArray(b[k]) ? b[k] : []).map((x) => JSON.stringify(x));
      const al = (Array.isArray(a[k]) ? a[k] : []).map((x) => JSON.stringify(x));
      const removed = new Set(bl.filter((x) => !al.includes(x)));
      const fl = (Array.isArray(f[k]) ? (f[k] as unknown[]) : []).map((x) => JSON.stringify(x));
      const kept = fl.filter((x) => !removed.has(x));
      for (const x of al) if (!bl.includes(x) && !kept.includes(x)) kept.push(x);
      f[k] = kept.map((x) => JSON.parse(x));
    } else {
      const v = merge3(f[k], b[k], a[k]);
      if (v === undefined) delete f[k];
      else f[k] = v;
    }
  }
  for (const k of MAP_KEYS) if (isMap(f[k]) && Object.keys(f[k] as object).length === 0) delete f[k];
  if (Array.isArray(f.handoff_issues) && f.handoff_issues.length === 0) delete f.handoff_issues;
  return f as unknown as MaestroSession;
}
