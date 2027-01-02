// The task queue `/to-maestro-tasks` writes under <project>/.claude/maestro-tasks/.
//
// PORTED FROM apps/ai-tools-manager/src/utils/maestro-tasks.ts. The cascade logic here is kept
// in sync with plugins/maestro/scripts/lib/maestro-tasks.cjs so a close from the UI and
// one from the orchestrator can't disagree about which tasks are ready.

import fs from "node:fs";
import path from "node:path";

import type { MaestroTask, TaskStatus } from "./contracts.js";
export type { MaestroTask, TaskStatus };

import { mainCheckoutRoot } from "./worktree.js";
import { parseLandingRecord, type LandingRecord } from "./landing-record.js";
import { readClaims, deleteClaimIfAny, type TaskClaim } from "./claims.js";
import {
  assertFreshShared,
  assertFreshTaskBodies,
  readCurrentShared,
  stampTaskBodies,
  writeStamped,
} from "./shared-stamp.js";
import { isContainerWorker } from "./worker-runtime.js";
import { isReviewFile } from "./human-review-gate.js";
import { hasAcceptanceCriteria } from "./runtime-helpers.js";
export { CLAIMS_DIR_NAME, claimsDirFor, claimTask, releaseTask } from "./claims.js";
export type { TaskClaim, ClaimResult, ReleaseResult } from "./claims.js";

/** The queue's folder, project-relative with `/` separators; uninstall.ts names its purge target with it. */
export const TASKS_SUBDIR = ".claude/maestro-tasks";
const STATUS_FILE = "status.json";

interface StatusEntry {
  status?: TaskStatus;
  blockedBy?: string[];
  /** The epic this task belongs to (`084`). Owned by `setTaskEpic`; every other writer preserves it. */
  epic?: string;
  /**
   * `146`: set on a done task that ran in a worktree whose branch is not merged yet. Absent means
   * merged, so entries written before this field need no migration. Only a task inside an epic
   * waits on it. Every rebuild preserves it; `closeTask` (the UI close) never sets it.
   */
  unmerged?: true;
  /** `192`: the landing result, written only by the task-status command. Every rebuild preserves it. */
  landing?: LandingRecord;
}
type StatusMap = Record<string, StatusEntry>;

export function tasksDirFor(projectRoot: string): string {
  // `074`: the queue is ALWAYS the main checkout's, even when called from inside a session's git
  // worktree — status.json and claims are shared state, never forked per worktree.
  return path.join(mainCheckoutRoot(projectRoot), TASKS_SUBDIR);
}

function parseTitle(content: string, filename: string): string {
  const m = content.match(/^#\s+(.+?)\s*$/m);
  return m ? m[1] : filename.replace(/\.md$/, "");
}

/**
 * The `## <heading>` section of a task file, heading line included, up to the next `## ` heading
 * (or the end of the file); null when the heading is absent. `maestro-tasks.cjs` carries the same cut.
 */
export function sectionOf(content: string, headingPattern: RegExp): string | null {
  const start = content.search(headingPattern);
  if (start === -1) return null;
  const rest = content.slice(start);
  const nextHeading = rest.slice(1).search(/^##\s/m);
  return nextHeading === -1 ? rest : rest.slice(0, nextHeading + 1);
}

/**
 * Pull the sibling filenames referenced in the "## Blocked by" section. The skill writes them
 * backtick-wrapped (e.g. `002-other-slice.md`); "None" → [].
 */
export function parseBlockedBy(content: string): string[] {
  const body = sectionOf(content, /^##\s+Blocked by\s*$/m);
  if (body === null) return [];
  const refs = body.match(/`(\d{3}-[\w-]+\.md)`/g) ?? [];
  return Array.from(new Set(refs.map((r) => r.replace(/`/g, ""))));
}

/** A `## Post-Mortem` heading line with the blank lines after it, never the next line's indentation. */
const POST_MORTEM_HEADING = /^##[^\S\r\n]+Post-Mortem[^\S\r\n]*$(?:[^\S\r\n]*\r?\n)*/m;
const POST_MORTEM_HEADINGS = new RegExp(POST_MORTEM_HEADING.source, "gm");

/**
 * `464`: the exact text of a task file's Post-Mortem section, heading included. Unlike `sectionOf`,
 * another `## Post-Mortem` heading never ends it: only a different `## ` heading does. For a save,
 * which finds the section by this text; a reader uses `extractPostMortemSection`.
 */
function rawPostMortemSection(content: string): string | null {
  const start = content.search(POST_MORTEM_HEADING);
  if (start === -1) return null;
  const rest = content.slice(start);
  const nextHeading = rest.slice(1).search(/^##(?![^\S\r\n]+Post-Mortem[^\S\r\n]*$)\s/m);
  return nextHeading === -1 ? rest : rest.slice(0, nextHeading + 1);
}

/**
 * Pull the "## Post-Mortem" section (heading included) the orchestrator or `/maestro-post-mortem`
 * appended to a task file, if any, with repeated heading lines left out (`464`). Every reader of the
 * section uses this rule; `maestro-tasks.cjs` carries its twin for the scripts.
 */
export function extractPostMortemSection(content: string): string | null {
  const section = rawPostMortemSection(content);
  if (section === null) return null;
  return `## Post-Mortem\n\n${section.replace(POST_MORTEM_HEADINGS, "")}`.trim();
}

/** The bullets of a text to save, without a `## Post-Mortem` heading at its top; throws when none are left. */
function postMortemBullets(text: string): string {
  let bullets = text.trim();
  while (bullets.search(POST_MORTEM_HEADING) === 0) bullets = bullets.replace(POST_MORTEM_HEADING, "").trim();
  if (!bullets) throw new Error("no problem to record: the text is empty or holds only the ## Post-Mortem heading");
  return bullets;
}

function readStatusMap(dir: string): StatusMap {
  try {
    return statusMapOf(fs.readFileSync(path.join(dir, STATUS_FILE), "utf8"));
  } catch {
    return {};
  }
}

/** The tracker's text as a status map; anything unparseable is an empty tracker, as `readStatusMap` reads it. */
function statusMapOf(text: string | null): StatusMap {
  if (text === null) return {};
  try {
    const data: unknown = JSON.parse(text);
    return data && typeof data === "object" ? (data as StatusMap) : {};
  } catch {
    return {};
  }
}

/** Atomic write, sorted keys — a save from either side produces a stable, reviewable diff. */
function writeStatusMap(dir: string, statusMap: StatusMap): void {
  fs.mkdirSync(dir, { recursive: true });
  const ordered: StatusMap = {};
  for (const k of Object.keys(statusMap).sort((a, b) => a.localeCompare(b))) {
    ordered[k] = statusMap[k];
  }
  const target = path.join(dir, STATUS_FILE);
  // `191`: stamped, so a container can tell its view of the file is stale (shared-stamp.ts)
  writeStamped(target, `${JSON.stringify(ordered, null, 2)}\n`);
  // `200`: the host also stamps the task bodies, so a hand edit (a manager's `## Manager direction`)
  // is current in the stamp list the next time a stale container looks.
  if (!isContainerWorker()) stampTaskBodies(dir);
}

function listTaskFiles(dir: string): string[] {
  try {
    // Numbered files sort lexicographically into their topological run order.
    const named = fs
      .readdirSync(dir)
      // `130`: `<task>.review.md` files sit beside the tasks but are not tasks.
      .filter((f) => f.endsWith(".md") && !isReviewFile(f))
      .sort((a, b) => a.localeCompare(b));
    return withoutSideFiles(named, (f) => readFileSafe(dir, f));
  } catch {
    return [];
  }
}

/**
 * `196`: a worker's side file (`195-verify-timings.md`) is named like a task. Task numbers are unique,
 * so when several files share a number only the one(s) with a `## Acceptance criteria` section are
 * tasks (the first by name when none has it); the others are side files and never become entries.
 * Twin: `withoutSideFiles` in plugins/maestro/scripts/lib/maestro-tasks.cjs.
 */
export function withoutSideFiles(sorted: string[], read: (file: string) => string): string[] {
  const byNumber = new Map<string, string[]>();
  for (const f of sorted) {
    const n = /^(\d+)-/.exec(f)?.[1];
    if (n) byNumber.set(n, [...(byNumber.get(n) ?? []), f]);
  }
  const drop = new Set<string>();
  for (const group of byNumber.values()) {
    if (group.length < 2) continue;
    const tasks = group.filter((f) => hasAcceptanceCriteria(read(f)));
    const keep = new Set(tasks.length ? tasks : [group[0]]);
    for (const f of group) if (!keep.has(f)) drop.add(f);
  }
  return sorted.filter((f) => !drop.has(f));
}

function readFileSafe(dir: string, filename: string): string {
  try {
    return fs.readFileSync(path.join(dir, filename), "utf8");
  } catch {
    return "";
  }
}

/**
 * Recompute the full status map from the files on disk plus an authoritative done-set — the
 * single source of cascade logic. A blocker that no longer exists counts as satisfied.
 */
function buildStatusMap(dir: string, files: string[], doneSet: Set<string>, previous: StatusMap = {}): StatusMap {
  const fileSet = new Set(files);
  const unmerged = unmergedSetFrom(previous, doneSet);
  const prOpen = prOpenSetFrom(previous);
  const out: StatusMap = {};
  for (const filename of files) {
    const blockedBy = parseBlockedBy(readFileSafe(dir, filename));
    const epic = previous[filename]?.epic;
    const landing = previous[filename]?.landing;
    out[filename] = {
      status: doneSet.has(filename)
        ? "done"
        : blockersSatisfied(blockedBy, epic, doneSet, fileSet, unmerged, prOpen)
          ? "ready"
          : "blocked",
      blockedBy,
      // `084`: the tracker owns `epic`, the markdown never does, so a rebuild keeps what was linked.
      ...(epic ? { epic } : {}),
      // `146`: a done task stays unmerged until `merge` / `mark-merged` clears it.
      ...(doneSet.has(filename) && unmerged.has(filename) ? { unmerged: true as const } : {}),
      // `192`: the landing result is the task-status command's; a rebuild only carries it.
      ...(landing ? { landing } : {}),
    };
  }
  return out;
}

/**
 * `146`: whether every blocker of a task is satisfied. A blocker is satisfied when its file is gone
 * or it is done; inside an epic (`epic` set) it must also be merged, because the dependent starts
 * from a base that needs the blocker's code. Tasks outside an epic keep the plain done-or-gone rule,
 * except (`192`) that a blocker whose pull request is still open never counts, in an epic or not.
 */
function blockersSatisfied(
  blockedBy: string[],
  epic: string | undefined,
  doneSet: Set<string>,
  fileSet: Set<string>,
  unmerged: Set<string>,
  prOpen: Set<string>
): boolean {
  return blockedBy.every((b) => !fileSet.has(b) || (doneSet.has(b) && !prOpen.has(b) && !(epic && unmerged.has(b))));
}

/** `192`: the tasks whose landing result is an open pull request. */
function prOpenSetFrom(statusMap: StatusMap): Set<string> {
  return new Set(Object.keys(statusMap).filter((k) => statusMap[k]?.landing?.result === "pr-opened"));
}

/** `146`: the done tasks whose tracker entry says `unmerged: true`. */
function unmergedSetFrom(statusMap: StatusMap, doneSet: Set<string>): Set<string> {
  return new Set(Object.keys(statusMap).filter((k) => doneSet.has(k) && statusMap[k]?.unmerged === true));
}

function tasksFromFiles(
  dir: string,
  files: string[],
  statusMap: StatusMap,
  claims: Map<string, TaskClaim> = new Map()
): MaestroTask[] {
  const fileSet = new Set(files);
  const doneSet = new Set(files.filter((f) => statusMap[f]?.status === "done"));
  const unmerged = unmergedSetFrom(statusMap, doneSet);
  const prOpen = prOpenSetFrom(statusMap);

  return files.map((filename) => {
    const content = readFileSafe(dir, filename);
    const entry = statusMap[filename];
    const blockedBy = entry?.blockedBy ?? parseBlockedBy(content);
    let status: TaskStatus;
    if (entry?.status) {
      status = entry.status; // materialized in status.json — read it directly
    } else if (doneSet.has(filename)) {
      status = "done";
    } else {
      status = blockersSatisfied(blockedBy, entry?.epic, doneSet, fileSet, unmerged, prOpen) ? "ready" : "blocked";
    }
    // `146`: the blockers a task is waiting on only because they are not merged yet: inside an epic
    // any unmerged one, and (`192`) anywhere one whose pull request is open.
    const unmergedBlockers =
      status !== "done"
        ? blockedBy.filter(
            (b) => fileSet.has(b) && doneSet.has(b) && (prOpen.has(b) || (!!entry?.epic && unmerged.has(b)))
          )
        : [];
    // A tracker `ready` written before the task joined its epic (setTaskEpic does not recompute)
    // must not outlive an unmerged blocker.
    if (status === "ready" && unmergedBlockers.length) status = "blocked";
    return {
      filename,
      relativePath: path.posix.join(".claude", "maestro-tasks", filename),
      title: parseTitle(content, filename),
      blockedBy,
      status,
      content,
      claim: claims.get(filename) ?? null,
      ...(entry?.epic ? { epic: entry.epic } : {}),
      unmergedBlockers,
    };
  });
}

export function listTasks(projectRoot: string): MaestroTask[] {
  if (!projectRoot) return [];
  projectRoot = mainCheckoutRoot(projectRoot);
  const dir = tasksDirFor(projectRoot);
  const files = listTaskFiles(dir);
  const claims = readClaims(projectRoot, dir);
  return tasksFromFiles(dir, files, readStatusMap(dir), claims);
}

/**
 * Mark one task file done, then recompute the ready/blocked cascade for every task (a dependent
 * whose only blocker just closed flips to ready) and persist to status.json — the same operation
 * `maestro-task-status.cjs done` performs. Also releases the task's claim, if any (`066`): a done
 * task has nothing left for a claim to protect, and leaving one behind would just be extra state
 * for the next `readClaims` to reap for no reason.
 */
export function closeTask(projectRoot: string, filename: string): MaestroTask[] {
  if (!projectRoot) return [];
  projectRoot = mainCheckoutRoot(projectRoot);
  const dir = tasksDirFor(projectRoot);
  const files = listTaskFiles(dir);
  const existingStatus = readStatusMap(dir);
  const base = path.basename(filename);
  if (!files.includes(base)) return tasksFromFiles(dir, files, existingStatus, readClaims(projectRoot, dir));

  const doneSet = new Set(files.filter((f) => existingStatus[f]?.status === "done"));
  doneSet.add(base);
  deleteClaimIfAny(dir, base);
  return rebuildAndList(projectRoot, dir, files, existingStatus, doneSet);
}

/** The shared tail of `closeTask` and `deleteTask`: rebuild the tracker, persist it, return the list. */
function rebuildAndList(
  projectRoot: string,
  dir: string,
  files: string[],
  existingStatus: StatusMap,
  doneSet: Set<string>
): MaestroTask[] {
  const statusMap = buildStatusMap(dir, files, doneSet, existingStatus);
  writeStatusMap(dir, statusMap);
  return tasksFromFiles(dir, files, statusMap, readClaims(projectRoot, dir));
}

export interface SetEpicResult {
  /** Tasks whose entry now carries (or no longer carries) the epic. */
  changed: string[];
  /** Names with no task file. Reported, never invented as tracker entries; any of them aborts the write. */
  missing: string[];
}

/**
 * Link (`epic` = a slug) or unlink (`epic` = null) tasks in the tracker (`084`). The tracker is the
 * ONLY place a task's epic lives. Reads status.json immediately before writing and touches nothing
 * but the named entries' `epic`, so a concurrent writer's entries and statuses survive. A task
 * file missing from the tracker is derived first, the way `sync` would.
 */
export function setTaskEpic(projectRoot: string, filenames: string[], epic: string | null): SetEpicResult {
  const dir = tasksDirFor(projectRoot);
  const files = new Set(listTaskFiles(dir));
  // `191`: `epic link` / `unlink` read the tracker, change it and write it back: a container whose
  // view of it is stale refuses instead of overwriting the host's newer entries (shared-stamp.ts).
  assertFreshShared(path.join(dir, STATUS_FILE), "the task tracker (status.json)", isContainerWorker());
  assertFreshTaskBodies(dir, isContainerWorker());
  const map = readStatusMap(dir);
  const changed: string[] = [];
  const missing: string[] = [];
  for (const raw of filenames) {
    const name = path.basename(raw);
    if (!files.has(name)) {
      missing.push(name);
      continue;
    }
    const entry: StatusEntry = map[name] ?? buildStatusMap(dir, [name], new Set())[name];
    if (epic) entry.epic = epic;
    else delete entry.epic;
    map[name] = entry;
    changed.push(name);
  }
  // All or nothing: one unknown name means the caller mistyped, so nothing is written.
  if (missing.length) return { changed: [], missing };
  if (changed.length) writeStatusMap(dir, map);
  return { changed, missing };
}

/**
 * `200`: appends `text` (bullets) to a task file's `## Post-Mortem` section, creating the section when
 * absent, and re-stamps the file it wrote, so a container's own Maestro write never locks it out of its
 * next command. Any other edit made in a container stays refused until the host syncs. A stale task view
 * is refused first. `464`: a `## Post-Mortem` heading at the top of `text` is ignored, and a text with no
 * bullets is refused (throws). False for an unknown task. Twin of `appendPostMortem` in maestro-tasks.cjs.
 */
export function appendPostMortem(projectRoot: string, filename: string, text: string): boolean {
  const dir = tasksDirFor(projectRoot);
  assertFreshShared(path.join(dir, STATUS_FILE), "the task tracker (status.json)", isContainerWorker());
  assertFreshTaskBodies(dir, isContainerWorker());
  if (!listTaskFiles(dir).includes(filename)) return false;
  const file = path.join(dir, filename);
  const content = fs.readFileSync(file, "utf8");
  const bullets = postMortemBullets(text);
  const section = rawPostMortemSection(content);
  let next: string;
  if (section === null) {
    next = `${content.replace(/\s*$/, "\n")}\n## Post-Mortem\n\n${bullets}\n`;
  } else {
    const at = content.indexOf(section);
    const after = content.slice(at + section.length);
    next = `${content.slice(0, at)}${section.replace(/\s*$/, "\n")}${bullets}\n${after ? `\n${after}` : ""}`;
  }
  writeStamped(file, next);
  return true;
}

export interface TrackerEntry {
  status: TaskStatus | undefined;
  epic: string | undefined;
  /** `146`: done but its work is not merged yet. */
  unmerged: boolean;
  /** The task's `## Blocked by` references as the tracker recorded them (`085`: cross-epic edges). */
  blockedBy: string[];
  /** `192`: what became of the task's branch, or `null` before any landing attempt. */
  landing: LandingRecord | null;
}

/** The tracker as the epic module needs it (status, epic and blockers per task filename), read fresh. */
export function readTaskTracker(projectRoot: string): Record<string, TrackerEntry> {
  return trackerEntries(readStatusMap(tasksDirFor(projectRoot)));
}

/**
 * `391`: `readTaskTracker` as the host last wrote status.json. In a container whose view of it is stale, the
 * copy its stamp carries (`readCurrentShared`); with no valid copy, the stale refusal. The epic commands' one
 * tracker read (`freshTracker`). Twin of the tracker half of `currentTaskView` in maestro-tasks.cjs.
 */
export function readTaskTrackerCurrent(projectRoot: string): Record<string, TrackerEntry> {
  const file = path.join(tasksDirFor(projectRoot), STATUS_FILE);
  return trackerEntries(statusMapOf(readCurrentShared(file, "the task tracker (status.json)", isContainerWorker())));
}

/** `303`: a tracker read that says why it failed instead of answering with an empty tracker. */
export type StrictTrackerRead =
  { ok: true; file: string; tracker: Record<string, TrackerEntry> } | { ok: false; file: string; reason: string };

/**
 * `303`: `readTaskTracker`, except that a missing or unparseable status.json is reported, not read as
 * an empty tracker. Only `maestro-epic.cjs of` uses it, so an unreadable tracker is not mistaken for
 * "no epic"; every other reader keeps the lenient read.
 */
export function readTaskTrackerStrict(projectRoot: string): StrictTrackerRead {
  const file = path.join(tasksDirFor(projectRoot), STATUS_FILE);
  let text: string;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    return { ok: false, file, reason: code === "ENOENT" ? "does not exist" : `could not be read (${code ?? "error"})` };
  }
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, file, reason: "could not be parsed as JSON" };
  }
  if (!data || typeof data !== "object" || Array.isArray(data))
    return { ok: false, file, reason: "could not be parsed: it is not a JSON object" };
  return { ok: true, file, tracker: trackerEntries(data as StatusMap) };
}

function trackerEntries(map: StatusMap): Record<string, TrackerEntry> {
  const out: Record<string, TrackerEntry> = {};
  for (const [name, entry] of Object.entries(map))
    out[name] = {
      status: entry?.status,
      epic: entry?.epic,
      unmerged: entry?.unmerged === true,
      blockedBy: Array.isArray(entry?.blockedBy) ? entry.blockedBy : [],
      landing: parseLandingRecord(entry?.landing),
    };
  return out;
}

const POSTMORTEMS_LOG = "postmortems.log";

/**
 * Permanently delete a task file — the in-app "Delete task" action, distinct from `closeTask`
 * (which marks it done and keeps the file). If the file carries a `## Post-Mortem` section, its
 * content is preserved by appending it to `.claude/postmortems.log` (committed, one entry per
 * deleted ticket) before the file is removed, so `/maestro-post-mortem` has something to check
 * future problems against even after the ticket itself is gone.
 */
export function deleteTask(projectRoot: string, filename: string): MaestroTask[] {
  if (!projectRoot) return [];
  projectRoot = mainCheckoutRoot(projectRoot);
  const dir = tasksDirFor(projectRoot);
  const files = listTaskFiles(dir);
  const base = path.basename(filename);
  const existingStatus = readStatusMap(dir);
  if (!files.includes(base)) return tasksFromFiles(dir, files, existingStatus, readClaims(projectRoot, dir));

  const content = readFileSafe(dir, base);
  const section = extractPostMortemSection(content);
  if (section) {
    const title = parseTitle(content, base);
    const body = section.replace(/^##\s+Post-Mortem\s*\n?/, "").trim();
    const entry = `## ${title} (${base})\n\n${body}\n\n---\n\n`;
    fs.appendFileSync(path.join(projectRoot, ".claude", POSTMORTEMS_LOG), entry);
  }

  fs.rmSync(path.join(dir, base), { force: true });
  deleteClaimIfAny(dir, base);

  const remainingFiles = files.filter((f) => f !== base);
  const doneSet = new Set(remainingFiles.filter((f) => existingStatus[f]?.status === "done"));
  return rebuildAndList(projectRoot, dir, remainingFiles, existingStatus, doneSet);
}

export interface TaskQueueTailEvents {
  /** Full task list, re-derived the same way `listTasks` does, on subscribe. */
  init: (tasks: MaestroTask[]) => void;
  /**
   * The full re-derived task list, whenever the on-disk queue changed — a status flip in
   * status.json, a task file's own content, or a new task file appearing in the directory. There
   * is no incremental "entry" event the way the session log has one: a task file can be added,
   * edited or have its status change on any poll, and re-deriving the whole list is what
   * `listTasks` already does and is cheap for a queue this size.
   */
  update: (tasks: MaestroTask[]) => void;
}

/**
 * Watch a project's task queue directory (its .md files AND its status.json) and push the
 * re-derived task list on every change.
 *
 * Polls rather than fs.watch, same reasoning as `tailSessionLog`: a task file is created,
 * rewritten (status.json) and occasionally deleted by several different writers (the orchestrator,
 * `/to-maestro-tasks`, the in-app Close button, a hand edit), and fs.watch's create/append/delete
 * lifecycle is unreliable across those. The poll re-runs `listTasks` — the exact read path used
 * everywhere else — and only pushes when its serialized result changed, so a new task FILE
 * appearing is caught the same way a status change is: both change what `listTasks` returns.
 *
 * Returns an unsubscribe function.
 */
export function tailTasks(projectRoot: string, events: Partial<TaskQueueTailEvents>, intervalMs = 1000): () => void {
  let stopped = false;

  const snapshot = (): MaestroTask[] => listTasks(projectRoot);
  const fingerprint = (tasks: MaestroTask[]): string => JSON.stringify(tasks);

  const initial = snapshot();
  let last = fingerprint(initial);
  events.init?.(initial);

  const timer = setInterval(() => {
    if (stopped) return;
    const tasks = snapshot();
    const next = fingerprint(tasks);
    if (next !== last) {
      last = next;
      events.update?.(tasks);
    }
  }, intervalMs);

  return () => {
    stopped = true;
    clearInterval(timer);
  };
}
