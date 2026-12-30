/**
 * `416`: removes a FINISHED task's channel folder with no Claude call, from the hooks.
 *
 * {@link cleanFinishedScopes} is the one function that decides and cleans. `SessionEnd` (both
 * cleanup twins) and `SessionStart` (the heartbeat hook) call it for every scope; the host's
 * `finish-worker` calls it for that one task. It never throws and prints nothing.
 *
 * A `task-<NNN>` scope is finished when every tracker entry numbered `NNN` is `done`, carries no
 * `unmerged` flag, and either has a `merged` landing record or has no landing record and nothing
 * in its folder changed for {@link FINISHED_SCOPE_IDLE_MS} and no local `task-<NNN>` branch exists
 * (a task that never had a branch: one done on a branch in the main checkout has no `unmerged`
 * flag, so its branch keeps the folder). A
 * `pr-opened` or `refused` landing keeps it. No other live session may own the scope. Whatever
 * cannot be read (the tracker, a sessions folder, a live session's state) keeps everything.
 * Inside a Docker worker only the worker's own scope is ever considered, so a container never
 * cleans another task's folder.
 *
 * Removed from a finished scope: delivered messages (`.consumed/`), moved context parts
 * (`.context/`), loose files in the scope folder (the defect ledger), then the emptied folders.
 * Kept: every file still in a receiver lane (an undelivered message, a skill-gap report). Only
 * regular files are removed and only real folders are entered: a symbolic link is never followed,
 * and a channels root that is itself a link is refused. Every listing and removal goes through
 * `no-follow-fs.ts` with the channels root as root; a link met on the way stops the run.
 *
 * Skill-gap reports outlive cleanup and the 14-day age-out. {@link orphanGapReports} lists those
 * no live session will deliver, {@link gapReportNotice} is the one line the finishing commands
 * print, and {@link dropGapReports} retires named ones.
 */
import fs from "node:fs";
import path from "node:path";
import {
  CONSUMED_DIR_NAME,
  CONTEXT_DIR_NAME,
  SCRIBE_LANE,
  acknowledgeGaps,
  channelScopeFromState,
  channelsRoot,
  hasGapBlock,
  isChannelScope,
} from "./handoff-channels.js";
import { isSessionLive } from "./claims.js";
import { isContainerWorker } from "./docker-worker.js";
import { parseLandingRecord } from "./landing-record.js";
import { SESSION_WORKTREE_NAME, isValidSessionId, sessionPathsFor, sessionsRoot } from "./session-paths.js";
import {
  type ListedFile,
  isLinkRefusal,
  listFilesNoFollow,
  readDirNoFollow,
  readFileNoFollow,
  rmdirNoFollow,
  unlinkFileNoFollow,
} from "./no-follow-fs.js";
import { mainCheckoutRoot, worktreePathFor } from "./worktree.js";

/**
 * How long a finished task's folder with no landing record must sit unchanged before it goes: 24 hours, the
 * session sweep's old cap, kept here when `443` moved session retention to 7 days.
 */
export const FINISHED_SCOPE_IDLE_MS = 24 * 60 * 60 * 1000;

const TASK_SCOPE_RE = /^task-(\d+)$/;
const TRACKER_PATH = path.join(".claude", "maestro-tasks", "status.json");

export interface CleanFinishedOptions {
  now?: number;
  /**
   * The calling session. `scope`: its channel scope, read by a `SessionEnd` hook before
   * `endSessionState` may delete the session.json it comes from; without it the scope is read here.
   */
  self?: { id: unknown; ending: boolean; scope?: string | null } | null;
  /** Consider only this scope (`finish-worker`). */
  onlyScope?: string | null;
  /**
   * `finish-worker`: the worker of this task has been stopped, so a session whose main-checkout
   * pointer names the task's worktree does not hold the scope.
   */
  ignoreWorkerOf?: string | null;
}

export interface CleanFinishedResult {
  /** The scopes found finished and cleaned. */
  scopes: string[];
  /** Every path removed (files and folders). */
  removed: string[];
  /** Undelivered lane files left in a cleaned scope. */
  kept: string[];
  /** Why nothing was considered, when that is the case. */
  skipped?:
    | "container-other"
    | "channels-link"
    | "link-refused"
    | "no-channels"
    | "tracker-unreadable"
    | "sessions-unreadable"
    | "error";
}

type TrackerEntry = { status?: unknown; unmerged?: unknown; landing?: unknown };

class CannotTell extends Error {}

function readTracker(mainRoot: string): Record<string, TrackerEntry> | null {
  try {
    const raw: unknown = JSON.parse(fs.readFileSync(path.join(mainRoot, TRACKER_PATH), "utf8"));
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    return raw as Record<string, TrackerEntry>;
  } catch {
    return null;
  }
}

/** Real subfolders only (a link is not entered); a missing folder is empty, any other error throws. */
function realDirs(dir: string): string[] {
  return entries(dir)
    .filter((d) => d.isDirectory())
    .map((d) => d.name);
}

function entries(dir: string): fs.Dirent[] {
  try {
    return fs.readdirSync(dir, { withFileTypes: true });
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw new CannotTell(String(err));
  }
}

/** Tracker filenames numbered like `scope`. */
function entriesOf(tracker: Record<string, TrackerEntry>, num: string): [string, TrackerEntry][] {
  return Object.entries(tracker).filter(([name]) => /^(\d+)-/.exec(name)?.[1] === num);
}

/** The newest mtime anywhere under `dir`, links not followed. */
function newestMtime(dir: string): number {
  let newest = 0;
  try {
    newest = fs.lstatSync(dir).mtimeMs;
  } catch {
    return Date.now();
  }
  for (const d of entries(dir)) {
    const p = path.join(dir, d.name);
    if (d.isDirectory()) newest = Math.max(newest, newestMtime(p));
    else {
      try {
        newest = Math.max(newest, fs.lstatSync(p).mtimeMs);
      } catch {
        // Gone meanwhile.
      }
    }
  }
  return newest;
}

/** Does the tracker say `scope`'s task is done and landed? */
function trackerFinished(
  tracker: Record<string, TrackerEntry>,
  scope: string,
  scopeDir: string,
  mainRoot: string,
  now: number
): boolean {
  const num = TASK_SCOPE_RE.exec(scope)?.[1];
  if (!num) return false;
  const found = entriesOf(tracker, num);
  if (found.length === 0) return false;
  let needsIdle = false;
  for (const [, entry] of found) {
    if (!entry || typeof entry !== "object" || entry.status !== "done" || entry.unmerged === true) return false;
    if (entry.landing === undefined) needsIdle = true;
    else if (parseLandingRecord(entry.landing)?.result !== "merged") return false;
  }
  if (!needsIdle) return true;
  // With no merged landing record, only a task that never had a branch to land may be finished: a
  // task done on `task-<NNN>` in the main checkout carries no `unmerged` flag, so its branch is the
  // only sign it may still be unmerged. A branch, or refs that cannot be read, keeps the folder.
  if (taskBranchState(mainRoot, num) !== "absent") return false;
  return now - newestMtime(scopeDir) > FINISHED_SCOPE_IDLE_MS;
}

/**
 * Does the local branch `task-<num>` exist in the main checkout's repository? Read from the ref
 * files, never by spawning git. `absent` also for a folder that is no git checkout at all;
 * `unknown` for anything it cannot read for sure (a linked `.git` file, the reftable format, a read error).
 */
function taskBranchState(mainRoot: string, num: string): "present" | "absent" | "unknown" {
  const gitDir = path.join(mainRoot, ".git");
  const ref = `refs/heads/task-${num}`;
  try {
    const st = fs.lstatSync(gitDir);
    if (!st.isDirectory()) return "unknown";
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === "ENOENT" ? "absent" : "unknown";
  }
  try {
    fs.lstatSync(path.join(gitDir, "reftable"));
    return "unknown";
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") return "unknown";
  }
  try {
    fs.lstatSync(path.join(gitDir, ref));
    return "present";
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") return "unknown";
  }
  try {
    const packed = fs.readFileSync(path.join(gitDir, "packed-refs"), "utf8");
    return packed.split("\n").some((line) => line.trim().endsWith(` ${ref}`)) ? "present" : "absent";
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === "ENOENT" ? "absent" : "unknown";
  }
}

/** The main-checkout pointer of session `id`, raw (its worktree may be gone). */
function pointerPath(claudeDir: string, id: string): string | null {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(sessionsRoot(claudeDir), id, SESSION_WORKTREE_NAME), "utf8")) as {
      path?: unknown;
    };
    return typeof raw?.path === "string" ? raw.path : null;
  } catch {
    return null;
  }
}

/**
 * The scopes a live session holds, across the main checkout, `projectDir` and the worktrees of
 * `taskScopes`. Throws {@link CannotTell} for an unreadable sessions folder or a live session whose
 * state exists but cannot be parsed.
 */
function liveScopes(
  projectDir: string,
  mainRoot: string,
  tracker: Record<string, TrackerEntry> | null,
  taskScopes: string[],
  opts: CleanFinishedOptions,
  now: number
): Set<string> {
  const claudeDirs = new Set([path.join(mainRoot, ".claude"), path.join(projectDir, ".claude")]);
  const ignoredPointer = new Set<string>();
  for (const scope of taskScopes) {
    const num = TASK_SCOPE_RE.exec(scope)?.[1];
    if (!num || !tracker) continue;
    for (const [name] of entriesOf(tracker, num)) {
      const wt = worktreePathFor(mainRoot, name);
      if (!wt) continue;
      claudeDirs.add(path.join(wt, ".claude"));
      if (opts.ignoreWorkerOf === scope) ignoredPointer.add(path.resolve(wt));
    }
  }
  const selfId = opts.self && isValidSessionId(opts.self.id) ? opts.self.id : null;
  const held = new Set<string>();
  const seen = new Set<string>();
  for (const claudeDir of claudeDirs) {
    for (const d of entries(sessionsRoot(claudeDir))) {
      const id = d.name;
      if (!d.isDirectory() || !isValidSessionId(id)) continue;
      const key = `${claudeDir}\0${id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      if (id === selfId && opts.self?.ending) continue;
      const pointer = pointerPath(claudeDir, id);
      if (pointer && ignoredPointer.has(path.resolve(pointer))) continue;
      if (path.resolve(claudeDir, "..") !== mainRoot && ignoredPointer.has(path.resolve(claudeDir, ".."))) continue;
      if (id !== selfId && !isSessionLive(claudeDir, id, now)) continue;
      const statePath = sessionPathsFor(claudeDir, id)?.state;
      let state: unknown = null;
      if (statePath) {
        try {
          state = JSON.parse(fs.readFileSync(statePath, "utf8"));
        } catch (err) {
          if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw new CannotTell(String(err));
        }
      }
      held.add(channelScopeFromState(state, id));
    }
  }
  return held;
}

// Removal runs unsandboxed on the host (the SessionEnd and SessionStart hooks, `finish-worker`) inside
// `.claude/channels/`, a folder a Docker worker writes through its mount. So every listing and removal goes
// through `no-follow-fs.ts` with the channels root as root: each folder is opened no-follow and confirmed,
// and each act names its entry through that open folder, never by a path a worker could swap for a link in
// between (guard-design row 45). A link refusal stops the whole clean: the scope keeps what is left.

/** A worker planted a link on the way: nothing more is removed in this run. */
class LinkStop extends Error {}

function guarded<T>(act: () => T, fallback: T): T {
  try {
    return act();
  } catch (err) {
    if (isLinkRefusal(err)) throw new LinkStop(String(err));
    return fallback; // gone, or not removable: left for the age-out
  }
}

function listNoFollow(root: string, dir: string): fs.Dirent[] {
  return guarded(() => readDirNoFollow(root, dir) ?? [], []);
}

/** Unlink the regular file `p` (a link or anything else is left alone), inside its confirmed folder. */
function unlink(root: string, p: string, removed: string[]): void {
  if (guarded(() => unlinkFileNoFollow(root, p), false)) removed.push(p);
}

/** Remove the empty folder `p` inside its confirmed parent; rmdir never follows a link (ENOTDIR). */
function rmdir(root: string, p: string, removed: string[]): void {
  if (guarded(() => rmdirNoFollow(root, p), false)) removed.push(p);
}

/** Remove the regular files under `dir` (links left alone), then each folder it emptied. */
function removeTree(root: string, dir: string, removed: string[]): void {
  for (const d of listNoFollow(root, dir)) {
    const p = path.join(dir, d.name);
    if (d.isDirectory()) removeTree(root, p, removed);
    else if (d.isFile()) unlink(root, p, removed);
  }
  rmdir(root, dir, removed);
}

function cleanScope(root: string, scopeDir: string, removed: string[], kept: string[]): void {
  for (const d of listNoFollow(root, scopeDir)) {
    const p = path.join(scopeDir, d.name);
    if (d.isFile()) unlink(root, p, removed);
    else if (!d.isDirectory()) continue;
    else if (d.name === CONSUMED_DIR_NAME || d.name === CONTEXT_DIR_NAME) removeTree(root, p, removed);
    else {
      // A receiver lane: its files are undelivered, so they stay.
      for (const f of listNoFollow(root, p)) if (f.isFile()) kept.push(path.join(p, f.name));
      rmdir(root, p, removed);
    }
  }
  rmdir(root, scopeDir, removed);
}

/** Is the channels root a real folder? `null` when it does not exist, `false` for a link or file. */
function realRoot(root: string): boolean | null {
  try {
    return fs.lstatSync(root).isDirectory();
  } catch {
    return null;
  }
}

/**
 * Clean every finished task scope (see the header). Never throws; a failure keeps what it has not
 * removed yet.
 */
export function cleanFinishedScopes(projectDir: string, opts: CleanFinishedOptions = {}): CleanFinishedResult {
  const result: CleanFinishedResult = { scopes: [], removed: [], kept: [] };
  try {
    const now = opts.now ?? Date.now();
    const mainRoot = mainCheckoutRoot(projectDir);
    const root = channelsRoot(projectDir);
    const isReal = realRoot(root);
    if (isReal === null) return { ...result, skipped: "no-channels" };
    if (!isReal) return { ...result, skipped: "channels-link" };
    let candidates = realDirs(root).filter((n) => TASK_SCOPE_RE.test(n));
    if (opts.onlyScope) candidates = candidates.filter((n) => n === opts.onlyScope);
    if (isContainerWorker()) {
      // A container cleans at most its own task's folder, never another's.
      const own = opts.self ? (opts.self.scope ?? ownScope(projectDir, opts.self.id)) : null;
      candidates = candidates.filter((n) => n === own);
      if (candidates.length === 0) return { ...result, skipped: "container-other" };
    }
    if (candidates.length === 0) return result;
    const tracker = readTracker(mainRoot);
    if (!tracker) return { ...result, skipped: "tracker-unreadable" };
    const finished = candidates.filter((scope) =>
      trackerFinished(tracker, scope, path.join(root, scope), mainRoot, now)
    );
    if (finished.length === 0) return result;
    let held: Set<string>;
    try {
      held = liveScopes(projectDir, mainRoot, tracker, finished, opts, now);
    } catch {
      return { ...result, skipped: "sessions-unreadable" };
    }
    for (const scope of finished) {
      if (held.has(scope)) continue;
      result.scopes.push(scope);
      try {
        cleanScope(root, path.join(root, scope), result.removed, result.kept);
      } catch (err) {
        if (err instanceof LinkStop) return { ...result, skipped: "link-refused" };
        throw err;
      }
    }
    return result;
  } catch {
    return { ...result, skipped: "error" };
  }
}

function ownScope(projectDir: string, id: unknown): string | null {
  if (!isValidSessionId(id)) return null;
  const statePath = sessionPathsFor(path.join(projectDir, ".claude"), id)?.state;
  let state: unknown = null;
  try {
    if (statePath) state = JSON.parse(fs.readFileSync(statePath, "utf8"));
  } catch {
    return null;
  }
  return channelScopeFromState(state, id);
}

export interface GapReportRef {
  scope: string;
  fileName: string;
  path: string;
  ageMs: number;
}

/**
 * The skill-gap reports in a scope no live session holds: nothing will deliver them to a scribe, so
 * they wait for {@link dropGapReports} or a scribe run in that scope. Empty when anything cannot be read.
 * `418`: listed and read no-follow; a lane reached through a link, or a hard-linked report, is not listed.
 */
export function orphanGapReports(projectDir: string, now: number = Date.now()): GapReportRef[] {
  try {
    const mainRoot = mainCheckoutRoot(projectDir);
    const root = channelsRoot(projectDir);
    if (realRoot(root) !== true) return [];
    const scopes = realDirs(root).filter((n) => isChannelScope(n));
    const reports: GapReportRef[] = [];
    for (const scope of scopes) {
      const lane = path.join(root, scope, SCRIBE_LANE);
      for (const { name, mtimeMs } of laneFiles(root, lane)) {
        const p = path.join(lane, name);
        try {
          if (!hasGapBlock(readFileNoFollow(root, p) ?? "")) continue;
          reports.push({ scope, fileName: name, path: p, ageMs: now - mtimeMs });
        } catch {
          // Unreadable: not listed.
        }
      }
    }
    if (reports.length === 0) return [];
    const taskScopes = [...new Set(reports.map((r) => r.scope).filter((s) => TASK_SCOPE_RE.test(s)))];
    const held = liveScopes(projectDir, mainRoot, readTracker(mainRoot), taskScopes, {}, now);
    return reports.filter((r) => !held.has(r.scope));
  } catch {
    return [];
  }
}

/** The regular files of a lane; none when a link is on the way to it. Any other error throws. */
function laneFiles(root: string, lane: string): ListedFile[] {
  try {
    return listFilesNoFollow(root, lane);
  } catch (err) {
    if (isLinkRefusal(err)) return [];
    throw err;
  }
}

/**
 * The one-line notice the finishing commands print (`finish-worker`, `done` outside an epic, the
 * epic end boundary), or `null` when no orphaned skill-gap report exists. `statusScript` is the
 * absolute path of `maestro-task-status.cjs`.
 */
export function gapReportNotice(projectDir: string, statusScript: string, now: number = Date.now()): string | null {
  const n = orphanGapReports(projectDir, now).length;
  if (n === 0) return null;
  return `Maestro channels: ${n} unhandled skill-gap report${n === 1 ? "" : "s"} wait${n === 1 ? "s" : ""} for a scribe; list them: node ${statusScript} gap-reports`;
}

/**
 * Retire the named orphaned gap reports (absolute paths, as {@link orphanGapReports} lists them) to
 * their scope's `.consumed/scribe/`. A path that is not such a report, or that a link stands in the way of, is
 * skipped. Returns the full resolved paths retired: file names repeat across scopes, so compare those.
 */
export function dropGapReports(projectDir: string, paths: readonly string[], now: number = Date.now()): string[] {
  const listed = new Map(orphanGapReports(projectDir, now).map((r) => [path.resolve(r.path), r]));
  const dropped: string[] = [];
  for (const p of paths) {
    const ref = listed.get(path.resolve(p));
    if (!ref) continue;
    for (const entry of acknowledgeGaps(projectDir, ref.scope, [ref.fileName])) dropped.push(path.resolve(entry.path));
  }
  return dropped;
}
