// Epics (`084`): a named group of tasks coordinated by one resumable manager session.
//
//   <main checkout>/.claude/epics/<slug>/
//     EPIC.md          human-readable: goal, scope, decisions. Written once, then edited by hand.
//     state.json       machine-readable: manager session NAME, worker session NAMES, a log of
//                      report, note and acknowledgement entries, and the claimed epic boundaries
//                      (epic-boundary.ts). Never an address, never a task list.
//     inbox/rNNN-<task>.md   one durable report per finished task of the epic.
//     inbox/nNNN-from-<epic>.md   a cross-epic note from another epic's manager (`085`).
//     boundary/<phase>-<n>/       one epic boundary run: its scope file and the skills' saved output.
//
// What the module deliberately does NOT hold:
//   - A task list. A task belongs to an epic through the `epic` field of its entry in the task
//     tracker (status.json); `setTaskEpic` in tasks.ts owns that field. The tracker stays the one
//     source of truth, and `showEpic` derives membership from it on every call.
//   - A session address. Addresses are per process and change on restart. Names are stored; a
//     manager or worker finds the live session again by name through the agent listing.
//
// Concurrency: the manager and every worker write here and to the tracker. Every write to
// state.json happens under a short lock directory, reads the file immediately before writing, and
// changes only its own entry (a log append, the manager field, one worker), so a concurrent
// writer's entries survive. `fs`/`path` only: this is bundled for scripts that run under bare node.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  brokenRegistrations,
  formatBrokenRegistration,
  mainCheckoutRoot,
  worktreePathFor,
  type BrokenRegistration,
} from "./worktree.js";
import { isIgnoredFile, type GitRunner } from "./worktree-footprint.js";
import {
  createFileNoFollow,
  ensureIgnoredFolderNoFollow,
  errCode,
  isLinkRefusal,
  mkdirNoFollow,
  readDirNoFollow,
  readFileNoFollow,
  withLinkAdvice,
  writeFileNoFollow,
} from "./no-follow-fs.js";
import {
  assertFreshShared,
  isFreshShared,
  readCurrentShared,
  staleSharedMessage,
  writeStamped,
} from "./shared-stamp.js";
import { isContainerWorker } from "./worker-runtime.js";
import { MANAGER_MESSAGE_MARKER, MANAGER_VERDICT_LINE_HEAD, managerVerdictLineStart } from "./manager-review-label.js";
import {
  ensureTurnRecordDirs,
  newestTurnFromFiles,
  readTestedFile,
  writeTestedFile,
  writeTurnFile,
  writeTurnTombstone,
} from "./merge-turn-files.js";
import {
  decideFailure,
  launchesDir,
  parseTestRecord,
  readLaunchRecord,
  resolveMergeRuntime,
  type FailureDecision,
  type FailureKind,
  type MergeRuntime,
  type TestRecord,
} from "./merge-trust.js";
import { gateManagerApproval, isReviewFile, LATE_VERDICT_NOTE } from "./human-review-gate.js";
import {
  approvalRoute,
  approvalsDir,
  findApproval,
  projectKeyFor,
  resolveApprovalsInManager,
  resolveManagerApproval,
  type ApprovalRoute,
} from "./manager-approval.js";
import type { ChannelsBlockedReport } from "./types.js";
import {
  readTaskTracker,
  readTaskTrackerCurrent,
  readTaskTrackerStrict,
  setTaskEpic,
  tasksDirFor,
  type SetEpicResult,
  type TrackerEntry,
} from "./tasks.js";
import { claimSessionName, isSessionLive, readClaims } from "./claims.js";
import { formatLandingRecord, type LandingRecord } from "./landing-record.js";
import { declaresDone, isMergeRequestReport } from "./landing-guards.js";
import { projectRootCandidates } from "./gate-project.js";
import { isValidSessionId, listSessionIds } from "./session-paths.js";
import { storedName } from "./session-name.js";
import {
  DEFAULT_MAX_PARALLEL_WORKERS,
  readConfig,
  resolveManagerChannels,
  resolveMaxParallelWorkers,
  resolveOpenClosedManagerPolicy,
  resolveWorkerModel,
  type OpenPolicy,
} from "./config.js";
import {
  MANAGER_AUTOCOMPACT_FLAG,
  channelFlagFor,
  installedMaestroMarketplace,
  readChannelsBlocked,
} from "./manager-channels.js";
import {
  dockerLaunchCommandFor,
  removeWorkerTranscripts,
  removeWorkerModules,
  removeTaskWorkerModules,
  resolveWorkerCodeMode,
  resolveWorkerRuntime,
  resumableSession,
  workerTranscriptDir,
  WORKER_RUNTIME_SCRIPT,
  type WorkerRuntime,
} from "./worker-runtime.js";
import { shellQuoteAlways } from "./runtime-helpers.js";
import { withDirLock } from "./dir-lock.js";
import { excludedCommandHint, protectedCommandWithWhy } from "./protected-plugin.js";

export const EPICS_DIR = path.join(".claude", "epics");
/**
 * `235`: the task scopes' folder. A task in no epic can have a manager of its own: its scope is written
 * `task:<NNN>` and its state lives in `<main checkout>/.claude/managed-tasks/<NNN>/`, never under
 * `.claude/epics`, so the epic listings and the app's epic views never show it.
 */
export const MANAGED_TASKS_DIR = path.join(".claude", "managed-tasks");
const EPIC_FILE = "EPIC.md";
const STATE_FILE = "state.json";
const INBOX_DIR = "inbox";
const LOCK_DIR = ".lock";
const LOCK_WAIT_MS = 5000;
const LOCK_STALE_MS = 15000;

export interface EpicWorker {
  /** Session name, as the agent listing reports it. */
  name: string;
  /** The task it was last known to work on, if recorded. */
  task?: string;
  /**
   * `176`: the worker's herdr pane id, when the manager recorded it. A containerized worker has no
   * address the manager can SendMessage; the manager replies with `maestro-epic.cjs send` (`326`), which
   * types the line into this pane through `worker-delivery.ts`.
   */
  pane?: string;
  added_at: string;
  /**
   * `180`: set once the user confirmed the worker's session was stopped, or (`280`) once the manager
   * closed a Docker worker's pane itself. A finished worker keeps its
   * record (name, task) but its pane id is dropped, so it is no longer listed as active. `447`: recording it
   * again (`addWorker`, a relaunch) clears this, so the record never says a running worker is stopped.
   */
  finished_at?: string;
  /**
   * `181`: the project's `worker_runtime` when this worker was launched. Recorded once (the first
   * record wins) and never changed by a later edit of maestro.json. Absent on a worker recorded
   * before this existed.
   */
  runtime?: WorkerRuntime;
  /**
   * `181`: the project's `manager_approval` when this worker was launched. The approval gate and the
   * approval commands use this value for this worker, not the live maestro.json.
   */
  manager_approval?: boolean;
  /** `194`: the project's `approvals_in_manager` when this worker was launched, recorded the same way. */
  approvals_in_manager?: boolean;
  /** `187`: whether this worker was launched with Code Mode on (`worker_code_mode`), recorded the same way. */
  code_mode?: boolean;
}

/** The settings recorded for a worker at launch (`181`, `194`, `187`). */
export interface WorkerLaunchSettings {
  runtime: WorkerRuntime;
  manager_approval: boolean;
  approvals_in_manager?: boolean;
  code_mode?: boolean;
}

// `176`: the marker a manager's typed line starts with; defined in `manager-review-label.ts` (`462`).
export { MANAGER_MESSAGE_MARKER, MANAGER_VERDICT_LINE_HEAD, managerVerdictLineStart };

const PANE_ID = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$/;

export function isValidPaneId(pane: string): boolean {
  return PANE_ID.test(pane);
}

export interface EpicReportEntry {
  kind: "report";
  /** `r001`, `r002`, ... unique within the epic. */
  id: string;
  task: string;
  /** Path of the report file relative to the epic directory. */
  file: string;
  at: string;
  /** Name of the reporting session, when it knew its own. */
  from?: string;
}

/**
 * A cross-epic note (`085`): another epic's manager telling this epic's manager about something
 * that affects it. Acknowledged exactly like a report; its ids (`n001`, ...) are a separate counter.
 */
export interface EpicNoteEntry {
  kind: "note";
  /** `n001`, `n002`, ... unique within the receiving epic. */
  id: string;
  /** The sending epic's slug. */
  from_epic: string;
  /** Name of the sending session, when it knew its own. */
  from?: string;
  subject?: string;
  /** `245`: the sender asked for an answer; only such a note can open a closed manager. */
  needs_reply?: true;
  /** Path of the note file relative to the epic directory. */
  file: string;
  at: string;
}

export interface EpicAckEntry {
  kind: "ack";
  id: string;
  /**
   * `171`: the acknowledged entry's own `file`, so an ack addresses exactly one entry even when two
   * share an id. An ack written before `171` has none; see `ackedEntries` for what it covers.
   */
  file?: string;
  at: string;
  by?: string;
}

/**
 * A worker's manager review request (`132`): the ticket is at a `manager review` stop and its
 * direction brief (a review file next to the task file) waits for the manager's verdict. It stays
 * in the inbox until a verdict is recorded for it, or a newer request for the same ticket
 * supersedes it.
 */
export interface EpicReviewEntry {
  kind: "review";
  /** `m001`, `m002`, ... unique within the epic. */
  id: string;
  task: string;
  /** 1 for the ticket's first request, then one more per request: the round the re-request states. */
  round: number;
  /** The review file, relative to the main checkout (absolute when it lies outside it). */
  file: string;
  at: string;
  from?: string;
}

/**
 * `250`: a covered worker's question to its manager (a confidence-check clarification, a design-check
 * question, an unroutable HANDOFF label, a `blocked` verdict). The inbox file `inbox/qNNN-<task>.md`
 * holds the question text (copied from the worker's own question file), so the manager reads it where
 * it reads every inbox entry. It waits until an answer is recorded for its id. An answer is never an
 * approval.
 */
export interface EpicQuestionEntry {
  kind: "question";
  /** `q001`, `q002`, ... unique within the epic. */
  id: string;
  task: string;
  /** Path of the inbox file relative to the epic directory. */
  file: string;
  /** The worker's question file, as the worker named it (relative to the main checkout when inside it). */
  source?: string;
  at: string;
  from?: string;
}

/** The manager's answer to one question (`250`). The text itself lives in `.answers/<id>-<task>.json`. */
export interface EpicAnswerEntry {
  kind: "answer";
  /** The question's id (`qNNN`). */
  id: string;
  task: string;
  text: string;
  at: string;
  by?: string;
}

export type ReviewVerdict = "on-track" | "redirect" | "escalate";

export const REVIEW_VERDICTS: readonly ReviewVerdict[] = ["on-track", "redirect", "escalate"];

/**
 * Manager redirects allowed per ticket (`132`). With this many already recorded, the next verdict
 * that would redirect is recorded as an escalation to human review instead.
 */
export const MANAGER_REDIRECT_CAP = 1;

/** The verdict on one review request. `effective` is what the worker acts on (the cap applied). */
export interface EpicVerdictEntry {
  kind: "verdict";
  /** The review request's id (`mNNN`). */
  id: string;
  task: string;
  verdict: ReviewVerdict;
  effective: ReviewVerdict;
  /** True when a redirect was turned into an escalation by MANAGER_REDIRECT_CAP. */
  capped?: boolean;
  at: string;
  by?: string;
  /** `338`: the manager's note on a redirect or escalate (`review-verdict --note`), typed with the verdict. */
  note?: string;
}

/**
 * `355`: the host launcher refused to start a Docker worker before its container started (a stale or
 * missing image, no token, secrets, services, a missing plugin, another setup error). Never a report: it
 * never counts as a done report and never feeds the landing. Its file `inbox/fNNN-<task>.md` holds the
 * reason and the recovery (the printed fix, `remove-worker`, the relaunch). Acknowledged like a report.
 */
export interface EpicLaunchFailedEntry {
  kind: "launch-failed";
  /** `f001`, `f002`, ... unique within the epic. */
  id: string;
  task: string;
  /** Path of the inbox file relative to the epic directory. */
  file: string;
  /** The refusal's short class (`image`, `token`, `secrets`, ...): one unacknowledged entry per task and reason. */
  reason: string;
  /** The worker the refused launch was for. */
  worker?: string;
  at: string;
}

/** Everything that lands in an epic's inbox and waits for an acknowledgement (or, a review, a verdict). */
export type EpicInboxEntry =
  EpicReportEntry | EpicNoteEntry | EpicReviewEntry | EpicQuestionEntry | EpicLaunchFailedEntry;

export type EpicLogEntry =
  | EpicReportEntry
  | EpicNoteEntry
  | EpicReviewEntry
  | EpicAckEntry
  | EpicVerdictEntry
  | EpicQuestionEntry
  | EpicAnswerEntry
  | EpicLaunchFailedEntry;

/** The claimed start and end boundaries of an epic. Owned by epic-boundary.ts. */
export interface EpicBoundaries {
  /** HEAD of the main checkout at the epic's start moment. Never moved once recorded. */
  base?: string;
  /** Present once the boundary was claimed; `at` is its latest run. */
  start?: { at: string };
  end?: { at: string };
}

export interface EpicState {
  slug: string;
  created_at: string;
  /**
   * The manager session's NAME and, when the creating / re-registering command ran inside a Claude
   * Code session, its session id (`245`): what `claude --resume` takes to reopen a closed manager.
   * A rename keeps the recorded id unless the caller passes another.
   */
  manager: { name: string; set_at: string; session_id?: string } | null;
  workers: EpicWorker[];
  log: EpicLogEntry[];
  boundaries?: EpicBoundaries;
  /**
   * `194`: tasks whose worker's message to the manager failed, with the manager it failed to reach.
   * While that manager is still the recorded one, the worker asks the user in its own session.
   */
  unreachable?: Record<string, { manager: string; at: string; escalated?: boolean }>;
  /**
   * `288`: the one worker holding the merge turn, with the default-branch commit the manager handed
   * it. Written by `merge-turn` only.
   */
  merge_turn?: MergeTurn;
  /**
   * `288`: each task's test record, written by the worker's `tested` command. The worker's own claim
   * (the container can write this file): it routes the merge, it never makes the host run anything.
   */
  tested?: Record<string, TestRecord>;
  /**
   * `288`: red suites recorded per TASK (never per commit: a fix is a new commit), by `suite-failed`.
   * Only routes a failure; it never makes a red suite approvable.
   */
  suite_attempts?: Record<string, number>;
  /** `288`: where the latest red suite of each task was routed (`worker`, `rerun` or `user`). */
  suite_routes?: Record<string, FailureDecision["route"]>;
  /** `235`: a task scope's one task file name (`task:<NNN>` scopes only; an epic has none). */
  task?: string;
}

/** `288`: a merge turn: the task, the default-branch commit handed to its worker, and when. */
export interface MergeTurn {
  task: string;
  base: string;
  at: string;
}

const SLUG = /^[a-z0-9][a-z0-9-]{0,63}$/;

export function isValidEpicSlug(slug: string): boolean {
  return SLUG.test(slug);
}

// `235`: a manager scope is an epic slug or a task scope `task:<NNN>`. An epic slug cannot hold a colon,
// so the two never collide.
const TASK_SCOPE = /^task:(\d{1,6})$/;

/** `235`: the task number of a task scope (`task:235` gives `235`), or null for anything else. */
export function taskScopeNumber(scope: string): string | null {
  return TASK_SCOPE.exec(scope)?.[1] ?? null;
}

/** `235`: whether `scope` is written as a task scope, `task:<NNN>`. */
export function isTaskScope(scope: string): boolean {
  return TASK_SCOPE.test(scope);
}

/** `235`: an epic slug or a task scope: what every command taking an epic slug accepts. */
export function isValidScope(scope: string): boolean {
  return isValidEpicSlug(scope) || isTaskScope(scope);
}

/** `235`: the task scope a task file would have (`task:` and its number as the file name writes it), or null. */
export function taskScopeFor(filename: string): string | null {
  const num = /^(\d{1,6})-/.exec(path.basename(filename))?.[1];
  return num ? `task:${num}` : null;
}

/**
 * `235`: the one spelling of a task scope. Every number the grammar accepts names the same scope: `task:1`,
 * `task:01` and `task:000001` are the scope opened as `task:001` (its folder's name, the number as the task
 * file writes it). With no open scope of that number the scope is returned as written; an epic slug always is.
 */
export function canonicalScope(projectRoot: string, scope: string): string {
  const num = taskScopeNumber(scope);
  if (!num) return scope;
  const root = path.join(mainCheckoutRoot(projectRoot), MANAGED_TASKS_DIR);
  if (fs.existsSync(path.join(root, num, STATE_FILE))) return scope;
  try {
    const match = fs
      .readdirSync(root)
      .filter((d) => /^\d{1,6}$/.test(d) && Number(d) === Number(num) && fs.existsSync(path.join(root, d, STATE_FILE)))
      .sort()[0];
    return match ? `task:${match}` : scope;
  } catch {
    return scope;
  }
}

/**
 * `<main checkout>/.claude/epics/<slug>`, or null for an invalid slug (never a path escape). `235`: a task
 * scope `task:<NNN>` is `<main checkout>/.claude/managed-tasks/<NNN>`.
 */
export function epicDirFor(projectRoot: string, slug: string): string | null {
  const num = taskScopeNumber(canonicalScope(projectRoot, slug));
  if (num) return path.join(mainCheckoutRoot(projectRoot), MANAGED_TASKS_DIR, num);
  if (!isValidEpicSlug(slug)) return null;
  return path.join(mainCheckoutRoot(projectRoot), EPICS_DIR, slug);
}

function now(): string {
  return new Date().toISOString();
}

/**
 * Run `fn` while holding the epic's lock directory. A lock older than LOCK_STALE_MS is broken.
 * `171`: the lock holds an owner token, and release removes it only while the token is still ours,
 * so a writer whose lock was broken as stale never deletes the lock the next writer now holds.
 * `387`: a container can write the epic folder, so every lock act is no-follow with the epic folder as the root.
 * `451`: the lock itself is the shared `dir-lock.ts`, also used for a session's state.
 */
function withLock<T>(dir: string, fn: () => T): T {
  fs.mkdirSync(dir, { recursive: true });
  return withDirLock(dir, path.join(dir, LOCK_DIR), { waitMs: LOCK_WAIT_MS, staleMs: LOCK_STALE_MS, what: "epic" }, fn);
}

export function readEpicState(projectRoot: string, slug: string): EpicState | null {
  const dir = epicDirFor(projectRoot, slug);
  if (!dir) return null;
  // `191`: every read of an epic's state refuses in a container whose view of the file is stale, so
  // `show`, `reports`, `ready` and `list` never print the old state (shared-stamp.ts). Outside the try:
  // the refusal must not become "no such epic".
  assertFreshShared(path.join(dir, STATE_FILE), `epic "${slug}" state`, isContainerWorker());
  return parseEpicState(dir, slug);
}

/**
 * `221`: the epic state as this checkout shows it, with no freshness check. In a container it can be
 * older than the host's; only a caller that never writes it back and treats it as possibly old (the
 * inbox-only writes below) may use it.
 */
function readEpicStateLoose(projectRoot: string, slug: string): EpicState | null {
  const dir = epicDirFor(projectRoot, slug);
  return dir ? parseEpicState(dir, slug) : null;
}

function parseEpicState(dir: string, slug: string): EpicState | null {
  let text: string;
  try {
    text = fs.readFileSync(path.join(dir, STATE_FILE), "utf8");
  } catch {
    return null;
  }
  return parseEpicStateText(dir, slug, text);
}

/** An epic's state.json text as the state, or null when it does not parse as one. */
function parseEpicStateText(dir: string, slug: string, text: string): EpicState | null {
  try {
    const data: unknown = JSON.parse(text);
    if (!data || typeof data !== "object") return null;
    const s = data as Partial<EpicState>;
    return {
      // `235`: a task scope is named by its folder, whatever spelling of its number the caller used.
      slug: isTaskScope(slug) ? `task:${path.basename(dir)}` : slug,
      created_at: typeof s.created_at === "string" ? s.created_at : "",
      manager: s.manager && typeof s.manager.name === "string" ? s.manager : null,
      workers: Array.isArray(s.workers) ? s.workers : [],
      log: Array.isArray(s.log) ? s.log : [],
      ...(s.boundaries && typeof s.boundaries === "object" ? { boundaries: s.boundaries } : {}),
      ...(s.unreachable && typeof s.unreachable === "object" ? { unreachable: s.unreachable } : {}),
      ...(s.merge_turn && typeof s.merge_turn === "object" ? { merge_turn: s.merge_turn } : {}),
      ...(s.tested && typeof s.tested === "object" ? { tested: s.tested } : {}),
      ...(s.suite_attempts && typeof s.suite_attempts === "object" ? { suite_attempts: s.suite_attempts } : {}),
      ...(s.suite_routes && typeof s.suite_routes === "object" ? { suite_routes: s.suite_routes } : {}),
      ...(isTaskScope(slug) && typeof s.task === "string" ? { task: s.task } : {}),
    };
  } catch {
    return null;
  }
}

/**
 * `447`: a scope's workers for a gate. `readEpicState` reads a `workers` that is not a list as no workers; here
 * anything but a list of objects is `malformed`. A missing `workers` is too: every write of a state file puts the
 * list in, empty or not. `unreadable` is a file that is missing, cannot be read or does not parse.
 */
export function readScopeWorkersStrict(
  projectRoot: string,
  scope: string
): { ok: true; workers: EpicWorker[] } | { ok: false; kind: "unreadable" | "malformed"; detail: string } {
  const dir = epicDirFor(projectRoot, scope);
  const file = dir && path.join(dir, STATE_FILE);
  const unreadable = {
    ok: false,
    kind: "unreadable",
    detail: `the state.json of "${scope}" could not be read`,
  } as const;
  if (!file) return unreadable;
  assertFreshShared(file, `epic "${scope}" state`, isContainerWorker());
  let data: unknown;
  try {
    data = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return unreadable;
  }
  if (!data || typeof data !== "object") return unreadable;
  const workers = (data as { workers?: unknown }).workers;
  const malformed = (why: string) =>
    ({ ok: false, kind: "malformed", detail: `${file} is malformed: ${why}` }) as const;
  if (workers === undefined) return malformed('it has no "workers" list');
  if (!Array.isArray(workers)) return malformed('its "workers" is not a list');
  const bad = workers.findIndex((w) => !w || typeof w !== "object" || Array.isArray(w));
  if (bad !== -1) return malformed(`entry ${bad + 1} of its "workers" is not an object`);
  return { ok: true, workers: workers as EpicWorker[] };
}

function writeEpicState(dir: string, state: EpicState): void {
  const target = path.join(dir, STATE_FILE);
  // `191`: stamped, so a container can tell its view of the file is stale (shared-stamp.ts)
  writeStamped(target, `${JSON.stringify(state, null, 2)}\n`);
}

/**
 * Read-modify-write under the lock: `fn` receives the state as it is on disk right now, and a throw
 * from `fn` writes nothing. Exported for epic-boundary.ts only; not part of the plugin lib.
 * `391`: `currentView` reads the state as the host last wrote it (`readCurrentShared`: in a stale container, the
 * copy its stamp carries, read under the same lock the host writes under) instead of refusing a stale view.
 */
export function updateState<T>(
  projectRoot: string,
  slug: string,
  fn: (state: EpicState) => T,
  opts: { currentView?: boolean } = {}
): T {
  const dir = epicDirFor(projectRoot, slug);
  if (!dir || !fs.existsSync(path.join(dir, STATE_FILE))) throw new Error(`no epic "${slug}"`);
  return withLock(dir, () => {
    const file = path.join(dir, STATE_FILE);
    let state: EpicState | null;
    if (opts.currentView) {
      const text = readCurrentShared(file, `epic "${slug}" state`, isContainerWorker());
      state = text === null ? null : parseEpicStateText(dir, slug, text);
    } else {
      // `191`: a container whose view of state.json is stale refuses instead of overwriting the host's
      assertFreshShared(file, `epic "${slug}" state`, isContainerWorker());
      state = readEpicState(projectRoot, slug);
    }
    if (!state) throw new Error(`epic "${slug}" has an unreadable ${STATE_FILE}`);
    const result = fn(state);
    writeEpicState(dir, state);
    return result;
  });
}

/** `387`: a new epic's or task scope's folder, its inbox and its turn record folders, all no-follow below it. */
function makeScopeFolders(dir: string): void {
  fs.mkdirSync(dir, { recursive: true });
  withLinkAdvice(() => mkdirNoFollow(dir, path.join(dir, INBOX_DIR)));
  ensureTurnRecordDirs(dir);
}

/**
 * `387`: a new inbox entry `rel` (relative to the scope folder `dir`), created exclusively (as the `wx` flag
 * did) through the confirmed inbox folder, so a link planted as the inbox folder or as the entry is refused
 * and nothing is written outside the scope folder.
 */
function createInboxFile(dir: string, rel: string, text: string): void {
  withLinkAdvice(() => createFileNoFollow(dir, path.join(dir, rel), text));
}

export interface CreateEpicOptions {
  goal?: string;
  manager?: string;
  /** `245`: the creating session's id, recorded beside the manager name. */
  sessionId?: string;
}

/** Create the epic directory, its EPIC.md and state.json. Refuses an existing epic or a bad slug. */
export function createEpic(projectRoot: string, slug: string, options: CreateEpicOptions = {}): { dir: string } {
  if (isTaskScope(slug))
    throw new Error(`"${slug}" is a task scope, not an epic: open it with manage-task ${taskScopeNumber(slug)}`);
  const dir = epicDirFor(projectRoot, slug);
  if (!dir)
    throw new Error(
      `"${slug}" is not a valid epic name (lowercase letters, digits and dashes, starting with a letter or digit)`
    );
  if (fs.existsSync(path.join(dir, STATE_FILE))) throw new Error(`epic "${slug}" already exists`);
  makeScopeFolders(dir);
  const goal = options.goal?.trim() || "_State the goal of this epic._";
  const epicMd = path.join(dir, EPIC_FILE);
  try {
    // `387`: created new, no-follow: an EPIC.md already there (or a link planted as it) is left as is.
    withLinkAdvice(() =>
      createFileNoFollow(
        dir,
        epicMd,
        `# Epic: ${slug}\n\n## Goal\n\n${goal}\n\n## Scope\n\n_What is in and out of this epic._\n\n## Decisions\n\n_Record decisions here as the manager makes them._\n`
      )
    );
  } catch (err) {
    if (errCode(err) !== "EEXIST") throw err;
  }
  const state: EpicState = {
    slug,
    created_at: now(),
    manager: options.manager
      ? {
          name: options.manager,
          set_at: now(),
          ...(validSessionId(options.sessionId) ? { session_id: options.sessionId } : {}),
        }
      : null,
    workers: [],
    log: [],
  };
  writeEpicState(dir, state);
  return { dir };
}

export function listEpics(projectRoot: string): string[] {
  try {
    const root = path.join(mainCheckoutRoot(projectRoot), EPICS_DIR);
    return fs
      .readdirSync(root, { withFileTypes: true })
      .filter((e) => e.isDirectory() && fs.existsSync(path.join(root, e.name, STATE_FILE)))
      .map((e) => e.name)
      .sort();
  } catch {
    return [];
  }
}

/** `235`: every task scope with a state file, as `task:<NNN>`, sorted. Never part of `listEpics`. */
export function listTaskScopes(projectRoot: string): string[] {
  try {
    const root = path.join(mainCheckoutRoot(projectRoot), MANAGED_TASKS_DIR);
    return fs
      .readdirSync(root, { withFileTypes: true })
      .filter((e) => e.isDirectory() && /^\d{1,6}$/.test(e.name) && fs.existsSync(path.join(root, e.name, STATE_FILE)))
      .map((e) => `task:${e.name}`)
      .sort();
  } catch {
    return [];
  }
}

/** `235`: every manager scope: the epics, then the task scopes. What a lookup over all managers walks. */
export function listManagerScopes(projectRoot: string): string[] {
  return [...listEpics(projectRoot), ...listTaskScopes(projectRoot)];
}

/**
 * `447`: `listManagerScopes` for a gate: a scope that cannot be looked up is an error, never left out. Only a
 * missing scopes folder, or a scope folder with no state file, counts as "none there". A linked scope folder,
 * which the lists above skip, is included, so reading its state decides.
 */
export function listManagerScopesStrict(
  projectRoot: string
): { ok: true; scopes: string[] } | { ok: false; path: string; code: string } {
  const main = mainCheckoutRoot(projectRoot);
  const scopes: string[] = [];
  for (const [dir, prefix] of [
    [EPICS_DIR, ""],
    [MANAGED_TASKS_DIR, "task:"],
  ] as const) {
    let at = path.join(main, dir);
    try {
      for (const e of fs.readdirSync(at, { withFileTypes: true })) {
        if (!e.isDirectory() && !e.isSymbolicLink()) continue;
        if (prefix && !/^\d{1,6}$/.test(e.name)) continue;
        at = path.join(main, dir, e.name, STATE_FILE);
        if (fs.lstatSync(at, { throwIfNoEntry: false })) scopes.push(`${prefix}${e.name}`);
      }
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code ?? "error";
      if (code !== "ENOENT") return { ok: false, path: at, code };
    }
  }
  return { ok: true, scopes: scopes.sort() };
}

export interface EpicSummary {
  slug: string;
  /** Manager session name to message, or null when none is recorded. */
  manager: string | null;
  /** Reports and notes waiting for the manager's acknowledgement. */
  unacknowledged: number;
}

/** Every epic in the project with its manager and inbox backlog: how one manager finds the others. */
export function listEpicSummaries(projectRoot: string): EpicSummary[] {
  return listEpics(projectRoot).flatMap((slug) => {
    const state = readEpicState(projectRoot, slug);
    if (!state) return [];
    return [
      {
        slug,
        manager: state.manager?.name ?? null,
        unacknowledged: unacknowledgedReports(state, epicDirFor(projectRoot, slug)).length,
      },
    ];
  });
}

function validSessionId(id: unknown): id is string {
  return isValidSessionId(id);
}

/**
 * `266`: the slug of the epic whose recorded `manager.session_id` is `sessionId`, or null. Matched on the
 * id, never the name, so a renamed manager is still found.
 */
export function epicOfManagerSession(projectRoot: string, sessionId: string | null | undefined): string | null {
  if (!validSessionId(sessionId)) return null;
  for (const slug of listManagerScopes(projectRoot)) {
    if (readEpicState(projectRoot, slug)?.manager?.session_id === sessionId) return slug;
  }
  return null;
}

/**
 * Record the epic's manager. `245`: `sessionId` (the calling session's id, when there is one) is
 * stored beside the name; left out, the id already recorded is kept, so a rename never loses it.
 */
export function setManager(projectRoot: string, slug: string, name: string, sessionId?: string | null): void {
  updateState(projectRoot, slug, (s) => {
    const id = validSessionId(sessionId) ? sessionId : s.manager?.session_id;
    s.manager = { name, set_at: now(), ...(validSessionId(id) ? { session_id: id } : {}) };
  });
}

export interface OpenTaskScopeResult {
  scope: string;
  dir: string;
  /** The task's file name in `.claude/maestro-tasks/`. */
  task: string;
  /** True when this call opened the scope; false when it resumed one already open. */
  created: boolean;
}

/**
 * `235`: the one task file `arg` names (`task:<NNN>`, `<NNN>` or the file name, a path allowed), from the
 * `.md` files directly in the tasks folder. Throws when none matches or the number is ambiguous.
 */
export function resolveScopeTask(projectRoot: string, arg: string): string {
  const root = mainCheckoutRoot(projectRoot);
  const dir = tasksDirFor(root);
  let files: string[];
  try {
    files = fs.readdirSync(dir).filter((f) => /^\d{1,6}-.*\.md$/.test(f));
  } catch {
    throw new Error(`no task folder at ${dir}`);
  }
  const num = taskScopeNumber(arg) ?? (/^\d{1,6}$/.test(arg) ? arg : null);
  if (num) {
    const hits = files.filter((f) => Number(/^(\d+)-/.exec(f)?.[1]) === Number(num));
    if (hits.length === 1) return hits[0];
    if (hits.length > 1) throw new Error(`task ${num} is ambiguous: ${hits.sort().join(", ")}`);
    throw new Error(`no task numbered ${num} in ${dir}`);
  }
  const base = path.basename(arg);
  if (files.includes(base)) return base;
  throw new Error(`no task "${base}" in ${dir} (a task scope needs a numbered task file)`);
}

/**
 * `235`: open, or resume, the task scope of a task in no epic and record its manager. The state goes to
 * `<main checkout>/.claude/managed-tasks/<NNN>/`; the tracker is never touched, so the task's `epic` field
 * stays empty. Refuses a task that belongs to an epic, naming that epic and its manager: the epic's
 * manager runs it.
 */
export function openTaskScope(
  projectRoot: string,
  taskArg: string,
  options: { manager: string; sessionId?: string | null }
): OpenTaskScopeResult {
  const task = resolveScopeTask(projectRoot, taskArg);
  const epic = readTaskTracker(mainCheckoutRoot(projectRoot))[task]?.epic;
  if (epic) {
    const manager = readEpicStateLoose(projectRoot, epic)?.manager?.name;
    throw new Error(
      `"${task}" belongs to epic "${epic}", whose manager is ${manager ? `"${manager}"` : "not recorded"}: that epic's manager runs it, not a task scope`
    );
  }
  const scope = taskScopeFor(task);
  const dir = scope ? epicDirFor(projectRoot, scope) : null;
  if (!scope || !dir) throw new Error(`"${task}" has no task number, so it cannot have a task scope`);
  const existing = readEpicStateLoose(projectRoot, scope);
  if (existing) {
    if (existing.task !== task)
      throw new Error(
        `task scope "${scope}" is already open for "${existing.task ?? "(no task recorded)"}", not "${task}"`
      );
    setManager(projectRoot, scope, options.manager, options.sessionId);
    return { scope, dir, task, created: false };
  }
  makeScopeFolders(dir);
  const state: EpicState = {
    slug: scope,
    created_at: now(),
    manager: {
      name: options.manager,
      set_at: now(),
      ...(validSessionId(options.sessionId) ? { session_id: options.sessionId } : {}),
    },
    workers: [],
    log: [],
    task,
  };
  writeEpicState(dir, state);
  return { scope, dir, task, created: true };
}

/**
 * `181`: the project's CURRENT `worker_runtime`, `manager_approval` and `approvals_in_manager`, read
 * from the main checkout's maestro.json. What a worker record takes when it is created.
 */
export function currentLaunchSettings(projectRoot: string): WorkerLaunchSettings {
  const config = readConfig(mainCheckoutRoot(projectRoot));
  return {
    runtime: resolveWorkerRuntime(config),
    manager_approval: resolveManagerApproval(config),
    approvals_in_manager: resolveApprovalsInManager(config),
    code_mode: resolveWorkerCodeMode(config),
  };
}

/**
 * Record (or refresh) a worker session by name. Never stores an address.
 *
 * `181`, `194`: a worker's launch settings are recorded the first time it is recorded
 * (`settings`, default the project's current values) and are never overwritten by a later call, so
 * the launcher's record at launch and the manager's later `add-worker` agree, and editing
 * maestro.json afterwards changes nothing for a worker already on record.
 *
 * `447`: recording a finished worker again clears its `finished_at`: both callers (the `add-worker` command
 * and the Docker launcher, resume included) record a session that was just started, and the sandbox-exempt
 * `finish-worker` reads `finished_at` as "this session is stopped". A new caller must record a launch too.
 */
export function addWorker(
  projectRoot: string,
  slug: string,
  name: string,
  task?: string,
  pane?: string,
  settings?: WorkerLaunchSettings
): void {
  const paneId = pane?.trim() || undefined;
  if (paneId && !isValidPaneId(paneId)) throw new Error(`"${paneId}" is not a herdr pane id`);
  const launch = settings ?? currentLaunchSettings(projectRoot);
  updateState(projectRoot, slug, (s) => {
    const existing = s.workers.find((w) => w.name === name);
    if (existing) {
      delete existing.finished_at;
      if (task) existing.task = task;
      if (paneId) existing.pane = paneId;
      existing.runtime ??= launch.runtime;
      existing.manager_approval ??= launch.manager_approval;
      existing.approvals_in_manager ??= launch.approvals_in_manager;
      existing.code_mode ??= launch.code_mode;
    } else {
      s.workers.push({
        name,
        ...(task ? { task } : {}),
        ...(paneId ? { pane: paneId } : {}),
        added_at: now(),
        runtime: launch.runtime,
        manager_approval: launch.manager_approval,
        ...(typeof launch.approvals_in_manager === "boolean"
          ? { approvals_in_manager: launch.approvals_in_manager }
          : {}),
        ...(typeof launch.code_mode === "boolean" ? { code_mode: launch.code_mode } : {}),
      });
    }
  });
}

/**
 * The record of the worker on `task`, or null. A task worked twice (a finished worker, then a new
 * one) takes the active record, else the latest.
 */
export function recordedWorker(projectRoot: string, task: string): EpicWorker | null {
  const slug = epicOfTask(projectRoot, task);
  if (!slug) return null;
  // `221`: read-only, and a worker's launch settings are written once, so a container whose view of
  // state.json is behind the host's still reads the right record (the approval route and check).
  const state = readEpicStateLoose(projectRoot, slug);
  if (!state) return null;
  const base = path.basename(task);
  const mine = state.workers.filter((w) => w.task && path.basename(w.task) === base);
  return [...mine].reverse().find((w) => !w.finished_at) ?? mine[mine.length - 1] ?? null;
}

/**
 * `238`: the worker still recorded (not finished) for `task` in its epic, as `{ epic, name }`, or null. The
 * host merge keeps the task worktree while this is non-null; `finish-worker` removes it.
 */
export function activeWorkerOfTask(projectRoot: string, task: string): { epic: string; name: string } | null {
  const epic = epicOfTask(projectRoot, task);
  if (!epic) return null;
  const worker = recordedWorker(projectRoot, task);
  return worker && !worker.finished_at ? { epic, name: worker.name } : null;
}

/**
 * `238`: the herdr pane a launcher records for the worker it starts: its `--pane` flag, else the pane
 * herdr says it runs in (`HERDR_PANE_ID`). A first launch and a resume read it the same way, so a worker
 * relaunched in a new tab records the new pane. Undefined when neither is a valid pane id.
 */
export function launchPane(flag: string | undefined, env: Record<string, string | undefined>): string | undefined {
  for (const candidate of [flag, env.HERDR_PANE_ID]) {
    const pane = candidate?.trim();
    if (pane && isValidPaneId(pane)) return pane;
  }
  return undefined;
}

/**
 * `181`: the `manager_approval` recorded for the worker on `task`, or null when no worker of the
 * task's epic is on record for it with a recorded value.
 */
export function recordedManagerApproval(projectRoot: string, task: string): boolean | null {
  const value = recordedWorker(projectRoot, task)?.manager_approval;
  return typeof value === "boolean" ? value : null;
}

/**
 * `194`: is `approvals_in_manager` on for the worker on `task`? The value recorded at its launch,
 * else the live config's. Host and containerized workers alike.
 */
export function approvalsInManagerForTask(
  projectRoot: string,
  task: string,
  cfg: Parameters<typeof resolveApprovalsInManager>[0]
): boolean {
  return recordedWorker(projectRoot, task)?.approvals_in_manager ?? resolveApprovalsInManager(cfg);
}

export interface TaskApprovalRoute {
  route: ApprovalRoute;
  epic: string | null;
  manager: string | null;
  approvalsInManager: boolean;
  /** `isManagerSessionLive`, or null when it was not or could not be checked. */
  managerLive: boolean | null;
}

/**
 * `194`: is a session recorded under the manager's name open on this machine? Open is the task
 * claims' rule (`isSessionLive`: the heartbeat, else a recently written log), over the sessions of
 * every directory that could be this project's root. A manager name no session records is not live,
 * so the worker asks in its own session. Reads files only. A containerized worker cannot use it.
 */
export function isManagerSessionLive(projectRoot: string, manager: string, at: number = Date.now()): boolean {
  const claudeDirs = projectRootCandidates([projectRoot]).map((dir) => path.join(dir, ".claude"));
  const ids = new Set(claudeDirs.flatMap((dir) => listSessionIds(dir).filter((id) => storedName(dir, id) === manager)));
  return [...ids].some((id) => claudeDirs.some((dir) => isSessionLive(dir, id, at)));
}

/** `194`: where the stops of the worker on `task` are settled (see `approvalRoute`). */
export function approvalRouteForTask(
  projectRoot: string,
  task: string,
  cfg: Parameters<typeof resolveManagerApproval>[0],
  containerWorker: boolean
): TaskApprovalRoute {
  const epic = epicOfTask(projectRoot, task);
  // `221`: a read that decides the route and writes nothing: a container with an older state.json
  // than the host's still routes by the manager and settings recorded there.
  const state = epic ? readEpicStateLoose(projectRoot, epic) : null;
  const manager = state?.manager?.name ?? null;
  const approvalsInManager = !!state && approvalsInManagerForTask(projectRoot, task, cfg);
  // A container holds no view of the host's sessions, so only a host worker checks.
  const managerLive =
    approvalsInManager && manager && !containerWorker ? isManagerSessionLive(projectRoot, manager) : null;
  const route = approvalRoute({
    containerWorker,
    managerApproval: !!state && managerApprovalForTask(projectRoot, task, cfg, containerWorker),
    approvalsInManager,
    manager,
    unreachable: !!manager && state?.unreachable?.[path.basename(task)]?.manager === manager,
    userFallback:
      !!manager &&
      state?.unreachable?.[path.basename(task)]?.manager === manager &&
      state?.unreachable?.[path.basename(task)]?.escalated === true,
    managerLive,
  });
  return { route, epic, manager, approvalsInManager, managerLive };
}

/**
 * `194`: record that the worker on `task` could not message the epic's manager. `391`: from the state as the host
 * last wrote it (`currentView`), so a running container whose view of state.json is stale records it too.
 */
export function markManagerUnreachable(projectRoot: string, slug: string, task: string, escalated = false): void {
  updateState(
    projectRoot,
    slug,
    (s) => {
      if (!s.manager) return;
      // `219`: `escalated` is set only by the CLI, after it found the manager's pending escalation.
      s.unreachable = {
        ...s.unreachable,
        [path.basename(task)]: { manager: s.manager.name, at: now(), ...(escalated ? { escalated: true } : {}) },
      };
    },
    { currentView: true }
  );
}

/**
 * `194`: forget a failed send, because the worker is asking the manager again. `383`: the check is a
 * loose read, so a container whose view of state.json is older than the host's (the manager recorded a
 * verdict or an answer since it started) is not refused here; with no entry nothing is written. An entry
 * seen on a stale view is left alone (`"kept-stale"`): the 221 rule never rewrites the host's newer file
 * from an old view, and the entry may already be gone there. The route then follows that view, and the
 * next request from a container with a fresh view clears it.
 */
export function clearManagerUnreachable(
  projectRoot: string,
  slug: string,
  task: string
): "none" | "cleared" | "kept-stale" {
  const base = path.basename(task);
  if (!readEpicStateLoose(projectRoot, slug)?.unreachable?.[base]) return "none";
  const dir = epicDirFor(projectRoot, slug);
  if (dir && viewIsStale(dir)) return "kept-stale";
  updateState(projectRoot, slug, (s) => {
    delete s.unreachable?.[base];
  });
  return "cleared";
}

/**
 * `181`: does manager approval cover the worker on `task`? The recorded value for that worker, else
 * the live config's (see `gateManagerApproval`). `containerWorker` is whether the worker runs in a
 * container (the hook knows from its environment; the manager passes true for a docker worker).
 */
export function managerApprovalForTask(
  projectRoot: string,
  task: string,
  cfg: Parameters<typeof resolveManagerApproval>[0],
  containerWorker: boolean
): boolean {
  return gateManagerApproval({
    containerWorker,
    recorded: recordedManagerApproval(projectRoot, task),
    live: resolveManagerApproval(cfg),
  });
}

/**
 * `180`: record a worker as finished, after the user confirmed its session was stopped or (`280`)
 * `closeWorkerPane` closed it; it must come after the close, which needs the pane id. Drops the
 * stale pane id; the worker stays on record with `finished_at`. Throws for a worker the epic does
 * not know. Finishing twice keeps the first time.
 */
export function finishWorker(
  projectRoot: string,
  slug: string,
  name: string,
  home: string = os.homedir()
): { removedTranscripts: boolean } {
  const state = readEpicState(projectRoot, slug);
  if (!state) throw new Error(`no epic "${slug}"`);
  const worker = state.workers.find((w) => w.name === name);
  if (!worker) throw new Error(`epic "${slug}" has no worker "${name}"`);
  updateState(projectRoot, slug, (s) => {
    const w = s.workers.find((x) => x.name === name);
    if (!w) return;
    delete w.pane;
    w.finished_at ??= now();
    // `385`: a finished worker's turn is over: tombstone its turn file, if it is the newest.
    const dir = w.task ? epicDirFor(projectRoot, slug) : null;
    if (dir && w.task) writeTurnTombstone(dir, path.basename(w.task));
  });
  // `188`: a finished containerized worker's kept conversation is not resumable any more; remove it.
  // A host worker has no such directory.
  const removedTranscripts =
    worker.runtime === "docker" ? removeWorkerTranscripts(home, mainCheckoutRoot(projectRoot), name) : false;
  // `216`: and its container-only node_modules.
  if (worker.runtime === "docker") removeWorkerModules(home, mainCheckoutRoot(projectRoot), name);
  return { removedTranscripts };
}

/**
 * `188`: the command that resumes a stopped containerized worker with its conversation, or null when
 * the worker is not containerized or no conversation was kept. `runtime` is the worker's recorded one,
 * else the project's current one.
 */
export function resumeCommandFor(
  projectRoot: string,
  worker: string,
  filename: string,
  model: string | undefined,
  runtime: WorkerRuntime,
  home: string = os.homedir()
): string | null {
  if (runtime !== "docker") return null;
  if (!resumableSession(workerTranscriptDir(home, mainCheckoutRoot(projectRoot), worker))) return null;
  return dockerLaunchCommandFor(worker, filename, model, true);
}

export function removeWorker(projectRoot: string, slug: string, name: string, home: string = os.homedir()): void {
  const worker = readEpicState(projectRoot, slug)?.workers.find((w) => w.name === name);
  updateState(projectRoot, slug, (s) => {
    s.workers = s.workers.filter((w) => w.name !== name);
  });
  // `282`: dropping the record must not strand the worker's container node_modules: with no record,
  // `finish-worker` can never name the folder again.
  if (worker?.runtime === "docker") removeWorkerModules(home, mainCheckoutRoot(projectRoot), name);
}

/**
 * `282`: the container node_modules of workers launched for a landed `task` that no record can name
 * (a task outside every epic is never recorded, so `finish-worker` cannot reach it). Never touches a
 * worker still recorded for the task: that worker's `finish-worker` owns it. Returns the folder names removed.
 */
export function removeLandedTaskModules(projectRoot: string, task: string, home: string = os.homedir()): string[] {
  if (activeWorkerOfTask(projectRoot, task)) return [];
  return removeTaskWorkerModules(home, mainCheckoutRoot(projectRoot), task);
}

/** Link tasks to an epic in the tracker. Names with no task file come back in `missing`. */
export function linkTasks(projectRoot: string, slug: string, tasks: string[]): SetEpicResult {
  if (isTaskScope(slug)) throw new Error(`"${slug}" is a task scope, not an epic: link takes an epic`);
  if (!readEpicState(projectRoot, slug)) throw new Error(`no epic "${slug}"`);
  // `235`: all or nothing, like a missing task: one task still run by its own live manager refuses the whole link.
  for (const task of tasks) {
    const why = taskScopeLinkBlocker(projectRoot, task);
    if (why) throw new Error(`${why}. Nothing was linked.`);
  }
  return setTaskEpic(projectRoot, tasks, slug);
}

/**
 * `235`: why `task` cannot be linked to an epic now, or null. Refused while its task scope has a recorded,
 * live manager, unless the scope's worker for the task is finished; a closed manager or a finished worker
 * no longer holds it.
 */
function taskScopeLinkBlocker(projectRoot: string, task: string): string | null {
  const base = path.basename(task);
  const scope = taskScopeOfTask(projectRoot, base);
  if (!scope) return null;
  const state = readEpicStateLoose(projectRoot, scope);
  const manager = state?.manager?.name;
  if (!state || !manager || !isManagerSessionLive(projectRoot, manager)) return null;
  const mine = state.workers.filter((w) => w.task && path.basename(w.task) === base);
  if (mine.length && mine.every((w) => w.finished_at)) return null;
  return `"${base}" is managed on its own as task scope "${scope}" by the live manager "${manager}": link it once its worker is finished (finish-worker ${scope} <name>) or its manager is closed`;
}

export function unlinkTasks(projectRoot: string, tasks: string[]): SetEpicResult {
  return setTaskEpic(projectRoot, tasks, null);
}

/**
 * The session name recorded on `task`'s claim, or null when it has no claim or an unnamed one
 * (`113`). `add-worker --task` prefers it over the name the manager typed: the claim's name was
 * filled in by the worker's own CLI from its stored session name.
 */
export function taskClaimName(projectRoot: string, task: string): string | null {
  return claimSessionName(tasksDirFor(mainCheckoutRoot(projectRoot)), path.basename(task));
}

/**
 * `191`: the tracker as the epic commands read it. In a container a stale view would make `report`
 * judge a done task as not done (or the reverse), so it is never read. `391`: the copy the tracker's stamp
 * carries is read instead, and with no valid copy the stale refusal stands (shared-stamp.ts).
 */
function freshTracker(projectRoot: string): ReturnType<typeof readTaskTracker> {
  return readTaskTrackerCurrent(projectRoot);
}

/**
 * The manager scope a task belongs to: its epic from the tracker, else (`235`) its task scope when one was
 * opened for it, else null. Every report, approval, review and merge lookup goes through it.
 */
export function epicOfTask(projectRoot: string, filename: string): string | null {
  return scopeOfTask(projectRoot, filename);
}

/** `235`: the one task-to-scope lookup: the task's epic, else its task scope if one exists, else null. */
export function scopeOfTask(projectRoot: string, filename: string): string | null {
  // `221`: only the task's epic is read, and it never changes while the worker runs, so a tracker the
  // host has rewritten since this container started still answers it. Nothing here is written back.
  const name = path.basename(filename);
  return readTaskTracker(projectRoot)[name]?.epic ?? taskScopeOfTask(projectRoot, name);
}

/**
 * `235`: the task scope opened for `filename` (`task:<NNN>` with a state file recording this task), or null.
 * Read with no freshness check, like the tracker above: a task scope's task never changes.
 */
export function taskScopeOfTask(projectRoot: string, filename: string): string | null {
  const name = path.basename(filename);
  const scope = taskScopeFor(name);
  const dir = scope ? epicDirFor(projectRoot, scope) : null;
  if (!scope || !dir) return null;
  const state = parseEpicState(dir, scope);
  return state && state.task === name ? scope : null;
}

/**
 * `303`: `epicOfTask` for `maestro-epic.cjs of`, which must tell "no epic" apart from "could not
 * tell". A missing or unparseable tracker, and a task the tracker does not list, are errors with a
 * one-line message naming the tracker path (and the task); only a listed task answers.
 */
export function epicOfTaskStrict(
  projectRoot: string,
  filename: string
): { ok: true; epic: string | null } | { ok: false; message: string } {
  const name = path.basename(filename);
  const read = readTaskTrackerStrict(projectRoot);
  if (!read.ok)
    return { ok: false, message: `cannot tell the epic of "${name}": the task tracker ${read.file} ${read.reason}` };
  const entry = read.tracker[name];
  if (!entry)
    return { ok: false, message: `cannot tell the epic of "${name}": the task tracker ${read.file} does not list it` };
  return { ok: true, epic: entry.epic ?? taskScopeOfTask(projectRoot, name) };
}

/** A task's tracker status (`done`, `ready`, `blocked`, ...), or null when it is not in the tracker (`170`). */
export function taskStatusOf(projectRoot: string, filename: string): string | null {
  return freshTracker(projectRoot)[path.basename(filename)]?.status ?? null;
}

// ------------------------------------------------------- merge turn, test record, failures (`288`)

/**
 * `288`: which merge path the task takes, from evidence a worker cannot forge. The container can write
 * state.json, the tracker and the test record, so what they say about the runtime decides nothing in
 * the worker's favour: the host launcher's record under the user's home does (see merge-trust.ts).
 * With no worker record anywhere and no launch record the task is a plain session's, merged as before.
 */
export function mergeRuntimeOf(
  projectRoot: string,
  task: string,
  env: Record<string, string | undefined> = process.env
): { runtime: MergeRuntime | "unreadable"; why: string } {
  const base = path.basename(task);
  const project = projectKeyFor(projectRoot);
  const launch = readLaunchRecord(launchesDir(env.HOME || os.homedir(), env), project, base);
  let worker = recordedWorker(projectRoot, base);
  if (!worker) {
    // The tracker's epic field is the worker's to erase: look in every epic's own state too.
    for (const slug of listManagerScopes(projectRoot)) {
      const s = readEpicStateLoose(projectRoot, slug);
      const mine = (s?.workers ?? []).filter((w) => w.task && path.basename(w.task) === base);
      if (mine.length) {
        worker = mine[mine.length - 1] as EpicWorker;
        break;
      }
    }
  }
  return resolveMergeRuntime({ launch, recordedRuntime: worker?.runtime });
}

/**
 * `315`: whether `task` has a recorded, unfinished worker of its epic whose merge path is the host's. Such a
 * worker takes the merge turn as a Docker worker does: a conflicting branch goes back to it instead of a
 * host rebase, and the landing gate accepts its one handed merge. A task with no recorded worker (a plain
 * session's) is not one, and keeps the host rebase.
 */
export function isHostTaskWorker(
  projectRoot: string,
  task: string,
  env: Record<string, string | undefined> = process.env
): boolean {
  const worker = recordedWorker(projectRoot, task);
  if (!worker || worker.finished_at) return false;
  return mergeRuntimeOf(projectRoot, task, env).runtime === "host";
}

/** `288`: the epic a task belongs to, from the tracker, else from any epic's recorded workers (the tracker's field is the worker's to erase). */
export function epicSlugForTask(projectRoot: string, task: string): string | null {
  const name = path.basename(task);
  const fromTracker = epicOfTask(projectRoot, name);
  if (fromTracker) return fromTracker;
  for (const slug of listManagerScopes(projectRoot)) {
    const s = readEpicStateLoose(projectRoot, slug);
    if ((s?.workers ?? []).some((w) => w.task && path.basename(w.task) === name)) return slug;
  }
  return null;
}

/**
 * `288`: whether the USER's own signed answer approves the `merge` stop of `task` at `commit`.
 * The record lives in the approvals directory, which no container can write; a manager's own record
 * never counts here.
 */
export function userApprovedMerge(
  projectRoot: string,
  task: string,
  commit: string,
  env: Record<string, string | undefined> = process.env
): boolean {
  const epic = epicSlugForTask(projectRoot, task);
  if (!epic) return false;
  const root = approvalsDir(env.HOME || os.homedir(), env);
  return findApproval(root, { project: projectKeyFor(projectRoot), epic, task, stop: "merge" }, commit, {
    userOnly: true,
  }).ok;
}

/** `288`: the epic state read as this checkout shows it, for a caller that treats it as the worker's claim. */
export function epicStateLoose(projectRoot: string, slug: string): EpicState | null {
  return readEpicStateLoose(projectRoot, slug);
}

/**
 * `288`: the task's test record from its epic's state, or null. `385`: for a task whose merge runtime is
 * docker (`mergeRuntimeOf`: the host launch record, else the recorded worker), a record a stale container
 * wrote as `.tested/<task>.json` is read too. Of the two, the one whose commit is `branchTip` wins; when
 * both or neither are, the later `at`. A host worker's task reads state.json only.
 */
export function readTestRecord(
  projectRoot: string,
  task: string,
  branchTip?: string | null,
  env: Record<string, string | undefined> = process.env
): TestRecord | null {
  const slug = epicSlugForTask(projectRoot, task);
  if (!slug) return null;
  const name = path.basename(task);
  const fromState = parseTestRecord(readEpicStateLoose(projectRoot, slug)?.tested?.[name]);
  const dir = epicDirFor(projectRoot, slug);
  const fromFile =
    dir && mergeRuntimeOf(projectRoot, name, env).runtime === "docker" ? readTestedFile(dir, name) : null;
  if (!fromFile) return fromState;
  if (!fromState) return fromFile;
  const tip = branchTip?.toLowerCase();
  const onTip = (r: TestRecord) => !!tip && r.commit.toLowerCase() === tip;
  if (onTip(fromFile) !== onTip(fromState)) return onTip(fromFile) ? fromFile : fromState;
  const time = (r: TestRecord) => {
    const t = Date.parse(r.at);
    return Number.isNaN(t) ? -Infinity : t;
  };
  return time(fromFile) > time(fromState) ? fromFile : fromState;
}

/**
 * `288`: write the task's test record (the worker's `tested` command). `385`: a container whose view of
 * state.json is stale writes `.tested/<task>.json` instead and never rewrites state.json.
 */
export function recordTestRecord(projectRoot: string, slug: string, task: string, record: TestRecord): void {
  const dir = epicDirFor(projectRoot, slug);
  if (dir && viewIsStale(dir)) {
    writeTestedFile(dir, path.basename(task), record);
    return;
  }
  updateState(projectRoot, slug, (s) => {
    s.tested = { ...s.tested, [path.basename(task)]: record };
  });
}

/** `385`: whether `recordTestRecord` would write the stale-view file rather than state.json. */
export function testRecordGoesToFile(projectRoot: string, slug: string): boolean {
  const dir = epicDirFor(projectRoot, slug);
  return !!dir && viewIsStale(dir);
}

/**
 * `288`: the merge turn now held, or null. `385`: in a container whose view of state.json is stale, the
 * turn comes only from the newest valid `.merge-turns/` file the host wrote (`newestTurnFromFiles`), never
 * from the stale state.json: none, a tombstone or a tie is null. Host commands read state.json as before.
 */
export function mergeTurnOf(projectRoot: string, slug: string): MergeTurn | null {
  const dir = epicDirFor(projectRoot, slug);
  if (dir && viewIsStale(dir)) return newestTurnFromFiles(dir);
  return readEpicStateLoose(projectRoot, slug)?.merge_turn ?? null;
}

/** A turn is over once its task is merged (or has an open PR) or its worker is finished. */
function turnIsOver(projectRoot: string, state: EpicState, turn: MergeTurn): boolean {
  const entry = readTaskTracker(projectRoot)[turn.task];
  const result = entry?.landing?.result;
  if (result === "merged" || result === "pr-opened") return true;
  const mine = state.workers.filter((w) => w.task && path.basename(w.task) === turn.task);
  return mine.length > 0 && mine.every((w) => !!w.finished_at);
}

/**
 * `288`: give `task`'s worker the merge turn with the default-branch commit `base`. One worker at a
 * time: another task's turn that is not over refuses. The same task asking again replaces its base.
 */
export function claimMergeTurn(
  projectRoot: string,
  slug: string,
  task: string,
  base: string
): { ok: true; turn: MergeTurn } | { ok: false; message: string } {
  const name = path.basename(task);
  if (!/^[0-9a-f]{7,64}$/i.test(base)) return { ok: false, message: `"${base}" is not a commit SHA` };
  const dir = epicDirFor(projectRoot, slug);
  return updateState(projectRoot, slug, (s) => {
    const held = s.merge_turn;
    if (held && held.task !== name && !turnIsOver(projectRoot, s, held))
      return {
        ok: false as const,
        message: `${held.task} holds the merge turn (given ${held.at}); the other finished workers wait. Run merge-turn --release ${held.task} when it is over`,
      };
    s.merge_turn = { task: name, base, at: now() };
    // `385`: the same turn as a new file, which a running container sees even when its state.json is stale.
    if (dir) writeTurnFile(dir, name, base);
    return { ok: true as const, turn: s.merge_turn };
  });
}

/** `288`: end `task`'s merge turn (a no-op when it does not hold it). */
export function releaseMergeTurn(projectRoot: string, slug: string, task: string): boolean {
  const name = path.basename(task);
  const dir = epicDirFor(projectRoot, slug);
  return updateState(projectRoot, slug, (s) => {
    if (s.merge_turn?.task !== name) return false;
    delete s.merge_turn;
    // `385`: a tombstone, so a stale container no longer reads this task's turn file as held.
    if (dir) writeTurnTombstone(dir, name);
    return true;
  });
}

/** `288`: red suites recorded for `task` so far. */
export function suiteAttemptsOf(projectRoot: string, slug: string, task: string): number {
  const n = readEpicStateLoose(projectRoot, slug)?.suite_attempts?.[path.basename(task)];
  return typeof n === "number" && n > 0 ? Math.floor(n) : 0;
}

/**
 * `288`: record one red suite on `task` and say where it goes. The count is per task, kept in the
 * epic state; a worker that rewrites it only changes the route, because `approve` refuses any
 * merge whose suite is not green whatever the count is.
 */
export function recordSuiteFailure(
  projectRoot: string,
  slug: string,
  task: string,
  kind: FailureKind
): FailureDecision & { attempts: number } {
  return updateState(projectRoot, slug, (s) => {
    const name = path.basename(task);
    const before = Math.max(0, Math.floor(Number(s.suite_attempts?.[name]) || 0));
    s.suite_attempts = { ...s.suite_attempts, [name]: before + 1 };
    const decision = decideFailure(kind, before);
    s.suite_routes = { ...s.suite_routes, [name]: decision.route };
    return { ...decision, attempts: before + 1 };
  });
}

/** `288`: where the task's latest red suite was routed, or null when none is recorded. */
export function suiteRouteOf(projectRoot: string, slug: string, task: string): FailureDecision["route"] | null {
  const r = readEpicStateLoose(projectRoot, slug)?.suite_routes?.[path.basename(task)];
  return r === "worker" || r === "rerun" || r === "user" ? r : null;
}

const INBOX_PREFIX: Record<EpicInboxEntry["kind"], string> = {
  report: "r",
  note: "n",
  review: "m",
  question: "q",
  // `355`: f for a failed launch.
  "launch-failed": "f",
};

/**
 * The next id of `kind` in this epic: one past the highest ever used, so an id never repeats.
 *
 * `171`: "used" counts the inbox FILES as well as the log. The log lives in `state.json`, which this
 * repo commits, so a git operation in the main checkout (a stash, a checkout, a merge) can put back
 * an older `state.json` that lacks the latest entry while its untracked report file stays in the
 * inbox. Counting the log alone then hands the next writer that id again: two `r009` reports in one
 * epic. The files survive such a reset, so the highest of both is the one that never repeats.
 * Called under the epic lock, so two writers never read the same highest id.
 */
function nextInboxId(state: EpicState, kind: EpicInboxEntry["kind"], inboxDir?: string): string {
  const prefix = INBOX_PREFIX[kind];
  const used = state.log.filter((e) => e.kind === kind).map((e) => Number(e.id.slice(1)) || 0);
  if (inboxDir) {
    const file = new RegExp(`^${prefix}(\\d+)-`);
    let names: string[] = [];
    try {
      names = fs.readdirSync(inboxDir);
    } catch {
      // no inbox yet: the log is the whole history
    }
    for (const name of names) {
      const m = file.exec(name);
      if (m) used.push(Number(m[1]));
    }
  }
  return `${prefix}${String((used.length ? Math.max(...used) : 0) + 1).padStart(3, "0")}`;
}

export interface WrittenReport {
  epic: string;
  id: string;
  /** Absolute path of the report file in the epic's inbox. */
  file: string;
  /** Manager session name to message, or null when none is recorded (the report is saved anyway). */
  manager: string | null;
}

/**
 * `201`: the sender of a report or review request: the name passed in, else the claim's session
 * name. A value that is not a string (an option parser's `true`, a record) counts as not passed
 * instead of crashing on `.trim`.
 */
function senderOrClaim(sender: unknown, root: string, base: string): string | undefined {
  const typed = typeof sender === "string" ? sender.trim() : "";
  return typed || claimSessionName(tasksDirFor(root), base) || undefined;
}

/**
 * The done step's durable report: write `body` into the inbox of the epic `task` belongs to and
 * append a log entry. Returns null when the task belongs to no epic, which is the "behaves exactly
 * as today" case. The file lands whether or not a manager is running, so nothing is lost while it
 * is down; the notification afterwards is only a pointer.
 */
export function writeReport(projectRoot: string, task: string, body: string, sender?: string): WrittenReport | null {
  const base = path.basename(task);
  const slug = epicOfTask(projectRoot, base);
  if (!slug) return null;
  // `342`: an empty report tells the manager nothing and still reads as one more unacknowledged report.
  if (!body.trim()) throw new Error(`the report for "${base}" is empty or whitespace only: no report written`);
  // No sender given: the name the session recorded when it claimed the task (`done` deletes the
  // claim, so the command it prints carries --from; this covers a report written while it exists).
  const root = mainCheckoutRoot(projectRoot);
  const from = senderOrClaim(sender, root, base);
  const dir = epicDirFor(projectRoot, slug);
  if (!dir || !readEpicStateLoose(projectRoot, slug))
    throw new Error(`task "${base}" names epic "${slug}", which does not exist`);
  const put = (s: EpicState, logIt: boolean): WrittenReport => {
    const id = nextInboxId(s, "report", path.join(dir, INBOX_DIR));
    const rel = path.posix.join(INBOX_DIR, `${id}-${base.replace(/\.md$/, "")}.md`);
    const at = now();
    const header = `# Report ${id}: ${base}\n\n- Task: ${base}\n- Written: ${at}\n${from ? `- From session: ${from}\n` : ""}\n`;
    // Exclusive: a fresh id names a file that cannot exist yet; never overwrite one that somehow does.
    createInboxFile(dir, rel, `${header}${body.trim()}\n`);
    if (logIt) s.log.push({ kind: "report", id, task: base, file: rel, at, ...(from ? { from } : {}) });
    return { epic: slug, id, file: path.join(dir, rel), manager: s.manager?.name ?? null };
  };
  // `221`: a container whose state.json is behind the host's (the manager recorded a verdict, say)
  // writes the report as a NEW inbox file only, never rewriting state.json. The manager lists a report
  // file the log does not name (`orphanInboxEntries`), so nothing is lost.
  if (viewIsStale(dir)) return withLock(dir, () => put(looseViewOf(projectRoot, slug, dir), false));
  return updateState(projectRoot, slug, (s) => put(s, true));
}

/**
 * What `maestro-task-status.cjs done` prints for a task in an epic: the exact report command to run
 * next, naming the epic and its manager. Null for a task in no epic (nothing new is printed).
 * `sessionName` is the claim's session name, read before `done` deletes the claim.
 */
export function reportCommandFor(projectRoot: string, task: string, sessionName?: string | null): string | null {
  const base = path.basename(task);
  const slug = epicOfTask(projectRoot, base);
  if (!slug) return null;
  // `383`: loose, so a container's stale view still names the manager instead of losing the line.
  const manager = readEpicStateLoose(projectRoot, slug)?.manager?.name;
  const from = sessionName?.trim() ? ` --from "${sessionName.trim()}"` : "";
  // `201`: a containerized worker's SendMessage never arrives; only the inbox file does.
  const then = isContainerWorker()
    ? "then wait: you run in a container, so the manager reads only the inbox file this command writes, and your SendMessage never reaches it (send none, and call no ListAgents); its replies arrive as typed input in this pane"
    : "then message the manager if one is recorded";
  return (
    `Maestro epic: "${base}" belongs to epic "${slug}" (manager: ${manager ? `"${manager}"` : "no manager recorded"}). ` +
    `Your NEXT step is to report to the epic, ${then}: pipe the report body to\n` +
    `  node .claude/scripts/maestro-epic.cjs report --task "${base}"${from} --file -\n`
  );
}

export interface NoteOptions {
  /** The sending epic. Must exist and differ from the receiver. */
  fromEpic: string;
  /** Name of the sending session. */
  from?: string;
  subject?: string;
  /** `245`: the note needs an answer (`--needs-reply`). */
  needsReply?: boolean;
}

/** Same shape as a written report: the receiving epic, the note id, its file, the manager to message. */
export type WrittenNote = WrittenReport;

/**
 * A cross-epic note (`085`): write `body` into `toSlug`'s inbox as `inbox/nNNN-from-<fromEpic>.md`
 * and log it, both before returning. Like a report, it lands whether or not the receiving manager
 * is running; the message afterwards is only a pointer, and a resumed manager finds it
 * unacknowledged. Refuses an unknown or invalid receiver, an unknown sender, a note to the sender's
 * own epic, and an empty body.
 */
/**
 * Throws unless a note can go from `fromEpic` to `toSlug`: both exist and they differ. Exported so
 * the CLI can refuse BEFORE it reads a body from stdin, which may be held open.
 */
export function checkNoteRoute(projectRoot: string, toSlug: string, fromEpic: string): void {
  // `235`: a task scope sends and receives no cross-epic notes.
  for (const scope of [toSlug, fromEpic])
    if (isTaskScope(scope)) throw new Error(`"${scope}" is a task scope: a cross-epic note goes between two epics`);
  if (!readEpicState(projectRoot, toSlug)) throw new Error(`no epic "${toSlug}" to send a note to`);
  if (!readEpicState(projectRoot, fromEpic)) throw new Error(`no epic "${fromEpic}" to send a note from`);
  if (fromEpic === toSlug) throw new Error(`a note goes to ANOTHER epic; "${toSlug}" is the sender's own`);
}

export function writeNote(projectRoot: string, toSlug: string, body: string, options: NoteOptions): WrittenNote {
  const { fromEpic, from } = options;
  const subject = options.subject?.trim();
  checkNoteRoute(projectRoot, toSlug, fromEpic);
  const dir = epicDirFor(projectRoot, toSlug);
  if (!dir) throw new Error(`no epic "${toSlug}" to send a note to`);
  if (!body.trim()) throw new Error("the note is empty");
  return updateState(projectRoot, toSlug, (s) => {
    const id = nextInboxId(s, "note", path.join(dir, INBOX_DIR));
    const rel = path.posix.join(INBOX_DIR, `${id}-from-${fromEpic}.md`);
    const at = now();
    const header =
      `# Note ${id} from epic ${fromEpic}\n\n- From epic: ${fromEpic}\n` +
      `${from ? `- From session: ${from}\n` : ""}${subject ? `- Subject: ${subject}\n` : ""}${options.needsReply ? "- Needs reply: yes\n" : ""}- Written: ${at}\n\n`;
    createInboxFile(dir, rel, `${header}${body.trim()}\n`);
    s.log.push({
      kind: "note",
      id,
      from_epic: fromEpic,
      ...(from ? { from } : {}),
      ...(subject ? { subject } : {}),
      ...(options.needsReply ? { needs_reply: true as const } : {}),
      file: rel,
      at,
    });
    return { epic: toSlug, id, file: path.join(dir, rel), manager: s.manager?.name ?? null };
  });
}

const VERDICTS_DIR = ".verdicts";

/** `221`: the inbox file that points at review request `e` (`m001-<task>.md`), relative to the epic directory. */
function reviewPointerFile(e: EpicReviewEntry): string {
  return path.posix.join(INBOX_DIR, `${e.id}-${e.task.replace(/\.md$/, "")}.md`);
}

/**
 * `221`: a recorded verdict as its own file, `.verdicts/<id>-<task>.json`, beside the state. A file the
 * host replaces by rename (state.json) can keep its old content inside a running container, but a NEW
 * file is always visible there, so this is how a containerized worker learns a verdict without ever
 * rewriting state.json. Written in place and never committed; the log in state.json stays the record.
 */
function persistVerdict(dir: string, entry: EpicVerdictEntry): void {
  persistScopeRecord(dir, VERDICTS_DIR, entry);
}

/**
 * `387`: a verdict or answer record, `<folder>/<id>-<task>.json` in the scope folder `dir`, written in place
 * through the confirmed folder: a link planted as the folder, its `.gitignore` or the file, or a hard-linked
 * file, is refused and nothing is written outside the scope folder.
 */
function persistScopeRecord(dir: string, sub: string, entry: { id: string; task: string }): void {
  const folder = path.join(dir, sub);
  const file = path.join(folder, `${entry.id}-${entry.task.replace(/\.md$/, "")}.json`);
  withLinkAdvice(() => {
    ensureIgnoredFolderNoFollow(dir, folder);
    writeFileNoFollow(dir, file, `${JSON.stringify(entry, null, 2)}\n`);
  });
}

/**
 * `387`: the parsed `.json` records of `<dir>/<sub>`, oldest name first, listed and read through the confirmed
 * folder. No folder is none. A link planted as the folder or as a record, or a hard-linked record, is refused
 * (the refusal names it and what to do); a file being written, or not JSON, is skipped.
 */
function readScopeRecords(dir: string, sub: string): unknown[] {
  const folder = path.join(dir, sub);
  return withLinkAdvice(() => {
    const names = (readDirNoFollow(dir, folder) ?? [])
      .map((e) => e.name)
      .filter((n) => n.endsWith(".json"))
      .sort();
    const out: unknown[] = [];
    for (const name of names) {
      try {
        const text = readFileNoFollow(dir, path.join(folder, name));
        if (text !== null) out.push(JSON.parse(text));
      } catch (err) {
        if (isLinkRefusal(err)) throw err;
        // a file being written, or not ours: skip it
      }
    }
    return out;
  }, "read");
}

/** `221`: the verdicts recorded as files (see `persistVerdict`); malformed ones are skipped. */
function verdictFileEntries(dir: string): EpicVerdictEntry[] {
  const out: EpicVerdictEntry[] = [];
  for (const record of readScopeRecords(dir, VERDICTS_DIR)) {
    const data = (record ?? {}) as Partial<EpicVerdictEntry>;
    if (
      data.kind === "verdict" &&
      typeof data.id === "string" &&
      typeof data.task === "string" &&
      isReviewVerdict(data.verdict) &&
      isReviewVerdict(data.effective)
    )
      out.push(data as EpicVerdictEntry);
  }
  return out;
}

/** `221`: true in a container whose view of this epic's state.json is behind the host's. */
function viewIsStale(dir: string): boolean {
  return isContainerWorker() && !isFreshShared(path.join(dir, STATE_FILE));
}

/**
 * `297`: null, or the refusal to print, when this container shows an older `state.json` than the host's.
 * The merge turn changes while a worker runs, so a loose read of it can be wrong.
 */
export function staleEpicStateMessage(projectRoot: string, slug: string): string | null {
  const dir = epicDirFor(projectRoot, slug);
  if (!dir || !viewIsStale(dir)) return null;
  return staleSharedMessage(path.join(dir, STATE_FILE), `the state of epic "${slug}"`);
}

/** Adds the review requests whose inbox file the log does not name (see `orphanInboxEntries`) to `s.log`. */
function adoptOrphanReviews(s: EpicState, dir: string): void {
  for (const o of orphanInboxEntries(s, dir)) if (o.kind === "review") s.log.push(o);
}

/**
 * `221`: the epic as a container with a stale state.json can know it, for a write that goes to NEW
 * files only: the old state, the review requests its inbox files add and the verdicts its
 * `.verdicts/` files add. Never written back, so the host's newer state.json is never overwritten.
 */
function looseViewOf(projectRoot: string, slug: string, dir: string): EpicState {
  const s = readEpicStateLoose(projectRoot, slug);
  if (!s) throw new Error(`epic "${slug}" has an unreadable ${STATE_FILE}`);
  adoptOrphanReviews(s, dir);
  for (const v of verdictFileEntries(dir)) if (!s.log.some((e) => e.kind === "verdict" && e.id === v.id)) s.log.push(v);
  return s;
}

function isInboxEntry(e: EpicLogEntry): e is EpicInboxEntry {
  return (
    e.kind === "report" ||
    e.kind === "note" ||
    e.kind === "review" ||
    e.kind === "question" ||
    e.kind === "launch-failed"
  );
}

/** A report's or note's file name without `.md`: `r009-167-cut-the-number-of...`. */
function entryStem(entry: EpicInboxEntry): string {
  return path.posix.basename(entry.file).replace(/\.md$/, "");
}

/**
 * `171`: the reports and notes in `state` that have an acknowledgement, one entry each. An ack that
 * names its entry's `file` covers exactly that entry. An ack written before `171` names only an id;
 * it covers the latest entry with that id logged BEFORE it (the one the manager had just been told
 * about) and no other, so an inbox that already holds a duplicate id still lists the other entry.
 */
function ackedEntries(state: EpicState): Set<EpicInboxEntry> {
  const acked = new Set<EpicInboxEntry>();
  const seen: EpicInboxEntry[] = [];
  for (const e of state.log) {
    if (e.kind === "report" || e.kind === "note" || e.kind === "launch-failed") seen.push(e);
    if (e.kind !== "ack") continue;
    const target = e.file
      ? seen.find((x) => x.id === e.id && x.file === e.file)
      : [...seen].reverse().find((x) => x.id === e.id);
    if (target) acked.add(target);
  }
  return acked;
}

/**
 * `171`: the inbox entries an `ack` argument names. The argument is an id (`r009`), an id followed
 * by the start of the rest of its file name (`r009-167`), or the file name itself, with or without
 * `.md` or the `inbox/` directory. Matching stops at a `-` boundary, so `r009-16` names nothing.
 */
function matchInboxEntries(log: readonly EpicLogEntry[], selector: string): EpicInboxEntry[] {
  const wanted = path.posix.basename(selector.trim()).replace(/\.md$/, "");
  return log.filter((e): e is EpicInboxEntry => {
    if (!isInboxEntry(e)) return false;
    if (e.id === wanted) return true;
    if (e.kind === "review") return false;
    const stem = entryStem(e);
    return wanted.startsWith(`${e.id}-`) && (stem === wanted || stem.startsWith(`${wanted}-`));
  });
}

/**
 * `171`: report and note files in the inbox that no log entry names. A git operation that put back an
 * older `state.json` (see `nextInboxId`) drops the entry while its file stays, and the manager never
 * sees it again. Each comes back as the entry its file describes (id and task from the name, time and
 * sender from the header it was written with), oldest first, so it lists and acks like any other.
 */
function orphanInboxEntries(state: EpicState, epicDir: string): EpicInboxEntry[] {
  let names: string[];
  try {
    names = fs.readdirSync(path.join(epicDir, INBOX_DIR));
  } catch {
    return [];
  }
  // A review entry's `file` is the review file; its inbox pointer is named from its id and task.
  const named = new Set(
    state.log.filter(isInboxEntry).map((e) => (e.kind === "review" ? reviewPointerFile(e) : e.file))
  );
  const out: EpicInboxEntry[] = [];
  for (const name of names.sort()) {
    const m = /^([rnmqf])(\d+)-(.+)\.md$/.exec(name);
    if (!m) continue;
    const file = path.posix.join(INBOX_DIR, name);
    if (named.has(file)) continue;
    let text = "";
    try {
      text = fs.readFileSync(path.join(epicDir, INBOX_DIR, name), "utf8");
    } catch {
      continue;
    }
    const header = (label: string) => new RegExp(`^- ${label}: (.+)$`, "m").exec(text)?.[1]?.trim();
    const id = `${m[1]}${m[2]}`;
    const at = header("Written") ?? "";
    const from = header("From session");
    const rest = m[3] as string;
    if (m[1] === "r") out.push({ kind: "report", id, task: `${rest}.md`, file, at, ...(from ? { from } : {}) });
    else if (m[1] === "f") {
      // `355`: a launch failure written while state.json was stale, or dropped from the log by a git reset.
      const worker = header("Worker");
      out.push({
        kind: "launch-failed",
        id,
        task: `${rest}.md`,
        file,
        reason: header("Reason") ?? "setup",
        ...(worker ? { worker } : {}),
        at,
      });
    } else if (m[1] === "q") {
      // `250`: a question a container wrote while its state.json was stale (see `writeQuestion`).
      // `342`: a question the worker-question gate filed names its key, not a file.
      const source = header("Question file") ?? header("Question key");
      out.push({
        kind: "question",
        id,
        task: `${rest}.md`,
        file,
        ...(source ? { source } : {}),
        at,
        ...(from ? { from } : {}),
      });
    } else if (m[1] === "m") {
      // `221`: a review request a container wrote while its state.json was stale (see `writeReviewRequest`).
      const reviewFile = header("Review file");
      if (!reviewFile) continue;
      out.push({
        kind: "review",
        id,
        task: `${rest}.md`,
        round: Number(header("Round")) || 1,
        file: reviewFile,
        at,
        ...(from ? { from } : {}),
      });
    } else
      out.push({
        kind: "note",
        id,
        from_epic: header("From epic") ?? rest.replace(/^from-/, ""),
        file,
        at,
        ...(from ? { from } : {}),
      });
  }
  return out.sort((a, b) => a.at.localeCompare(b.at));
}

/** The log, plus (`171`) the inbox's orphaned report and note files after it when `epicDir` is given. */
function inboxLog(state: EpicState, epicDir?: string | null): EpicLogEntry[] {
  return epicDir ? [...state.log, ...orphanInboxEntries(state, epicDir)] : state.log;
}

/**
 * Records an acknowledgement of a report (`rNNN`) or a note (`nNNN`). Idempotent; an unknown id is an
 * error. `171`: `id` may also be the entry's handle (`r009-167`, see `matchInboxEntries`), and an id
 * that more than one entry shares is refused, naming each entry's handle, rather than acknowledging
 * one at random or both: the ack addresses exactly one entry, recorded with its file.
 */
export function acknowledgeReport(
  projectRoot: string,
  slug: string,
  id: string,
  by?: string
): "acknowledged" | "already" {
  const dir = epicDirFor(projectRoot, slug);
  return updateState(projectRoot, slug, (s) => {
    const log = inboxLog(s, dir);
    const matches = matchInboxEntries(log, id);
    if (matches.length === 0) throw new Error(`epic "${slug}" has no report or note "${id}"`);
    if (matches.length > 1) {
      const inbox = log.filter(isInboxEntry);
      throw new Error(
        `"${id}" names ${matches.length} entries in epic "${slug}": ack one of them by its handle (${matches
          .map((m) => inboxHandle(m, inbox))
          .join(", ")})`
      );
    }
    const entry = matches[0] as EpicInboxEntry;
    if (entry.kind === "review")
      throw new Error(
        `"${id}" is a manager review request: answer it with \`review-verdict --task ${entry.task} <on-track|redirect|escalate>\`, not ack`
      );
    if (entry.kind === "question")
      throw new Error(
        `"${id}" is a worker's question: answer it with \`answer --task ${entry.task} --file <answer file>\`, not ack`
      );
    if (ackedEntries(s).has(entry)) return "already";
    // An orphaned file's entry goes back into the log first, so the ack below has an entry to cover.
    if (!s.log.includes(entry)) s.log.push(entry);
    s.log.push({ kind: "ack", id: entry.id, file: entry.file, at: now(), ...(by ? { by } : {}) });
    return "acknowledged";
  });
}

/**
 * `221`: acknowledges the task's merge-request reports once the host has acted on them (merged,
 * refused or failed verification), so the manager's `reports` does not list them again. Returns the
 * ids acknowledged; nothing when the task is in no epic or has no such unacknowledged report.
 */
export function acknowledgeMergeRequestReports(projectRoot: string, task: string, by?: string): string[] {
  const base = path.basename(task);
  const slug = epicOfTask(projectRoot, base);
  const dir = slug ? epicDirFor(projectRoot, slug) : null;
  if (!slug || !dir) return [];
  // Nothing waiting: leave state.json (and its stamp) alone.
  const seen = readEpicStateLoose(projectRoot, slug);
  if (seen && !unacknowledgedReports(seen, dir).some((e) => e.kind === "report" && e.task === base)) return [];
  return updateState(projectRoot, slug, (s) => {
    const done: string[] = [];
    for (const e of unacknowledgedReports(s, dir)) {
      if (e.kind !== "report" || e.task !== base) continue;
      let body = "";
      try {
        body = fs.readFileSync(path.join(dir, e.file), "utf8");
      } catch {
        continue;
      }
      if (!isMergeRequestReport(body.replace(/^# Report[^\n]*\n\n(?:- [^\n]*\n)+\n/, ""))) continue;
      if (!s.log.includes(e)) s.log.push(e);
      s.log.push({ kind: "ack", id: e.id, file: e.file, at: now(), ...(by ? { by } : {}) });
      done.push(e.id);
    }
    return done;
  });
}

/**
 * `171`: what to type after `ack` to name `entry` alone. Its id when no other entry in `inbox` shares
 * it; otherwise the id plus the first part of the file name that sets it apart (`r009-167`), or the
 * whole file name when nothing shorter does.
 */
export function inboxHandle(entry: EpicInboxEntry, inbox: readonly EpicInboxEntry[]): string {
  if (entry.kind === "review" || inbox.filter((e) => e.id === entry.id).length < 2) return entry.id;
  const stem = entryStem(entry);
  const parts = stem.split("-");
  for (let n = 2; n < parts.length; n++) {
    const handle = parts.slice(0, n).join("-");
    const named = inbox.filter(
      (e) =>
        e.kind !== "review" && e.id === entry.id && (entryStem(e) === handle || entryStem(e).startsWith(`${handle}-`))
    );
    if (named.length === 1) return handle;
  }
  return stem;
}

/**
 * Reports and notes with no acknowledgement, and review requests still waiting for a verdict, oldest
 * first. A review request a newer request for the same ticket supersedes is no longer waiting.
 * `171`: given the epic's directory, a report or note file no log entry names is listed too, after
 * the logged ones (see `orphanInboxEntries`).
 */
export function unacknowledgedReports(state: EpicState, epicDir?: string | null): EpicInboxEntry[] {
  const acked = ackedEntries(state);
  const all = inboxLog(state, epicDir);
  // `221`: a verdict the host recorded is also a file in `.verdicts/`, which settles a request that
  // the log of an older state.json does not show decided.
  const decided = new Set(
    [...state.log, ...(epicDir ? verdictFileEntries(epicDir) : [])].filter((e) => e.kind === "verdict").map((e) => e.id)
  );
  const latest = new Map<string, string>();
  for (const e of all) if (e.kind === "review") latest.set(e.task, e.id);
  const answered = answeredQuestionIds(state, epicDir);
  return all.filter((e): e is EpicInboxEntry => {
    if (!isInboxEntry(e)) return false;
    if (e.kind === "question") return !answered.has(e.id);
    if (e.kind === "review") return !decided.has(e.id) && latest.get(e.task) === e.id;
    return !acked.has(e);
  });
}

/**
 * `173`: the handles (see `inboxHandle`) of the reports and notes still waiting for an
 * acknowledgement, oldest first, inbox files the log no longer lists included. What the epic-end
 * guard refuses on; review requests are not in it (they wait for a verdict, not an ack).
 */
export function unacknowledgedHandles(state: EpicState, epicDir: string): string[] {
  const inbox = inboxLog(state, epicDir).filter(isInboxEntry);
  return unacknowledgedReports(state, epicDir)
    .filter((e) => e.kind !== "review")
    .map((e) => inboxHandle(e, inbox));
}

/** One ticket's manager review history in an epic (`132`). */
export interface ReviewHistory {
  requests: EpicReviewEntry[];
  verdicts: EpicVerdictEntry[];
  /** Verdicts whose effective outcome was a redirect: what MANAGER_REDIRECT_CAP counts. */
  redirects: number;
  /** The latest request, when no verdict has been recorded for it yet. */
  open: EpicReviewEntry | null;
}

export function reviewHistory(state: EpicState, task: string): ReviewHistory {
  const base = path.basename(task);
  const requests = state.log.filter((e): e is EpicReviewEntry => e.kind === "review" && e.task === base);
  const verdicts = state.log.filter((e): e is EpicVerdictEntry => e.kind === "verdict" && e.task === base);
  const latest = requests.at(-1) ?? null;
  return {
    requests,
    verdicts,
    redirects: verdicts.filter((v) => v.effective === "redirect").length,
    open: latest && !verdicts.some((v) => v.id === latest.id) ? latest : null,
  };
}

export interface WrittenReviewRequest {
  epic: string;
  id: string;
  task: string;
  round: number;
  /** Absolute path of the review file. */
  file: string;
  /** Manager session name to message, or null when none is recorded (the fallback: human review). */
  manager: string | null;
  /** Manager redirects already recorded on this ticket. */
  redirects: number;
  cap: number;
  /** True when this exact request was already recorded and is still open (a re-send, not a new round). */
  already: boolean;
}

/** Where a stored review file path points, absolute. */
function reviewFilePath(root: string, file: string): string {
  return path.isAbsolute(file) ? file : path.join(root, file);
}

/**
 * The worker's review request at a `manager review` stop (`132`): log that `task`'s review file
 * waits for the manager's verdict, numbered as the ticket's next round. Returns null when the task
 * belongs to no epic (the worker falls back to human review). Refuses a review file that does not
 * exist or is not one of this task's review files, so the request can never go out before the brief
 * is written. Recording the same file again while its request is still open is a re-send: the
 * existing request comes back with `already` and nothing is logged.
 */
export function writeReviewRequest(
  projectRoot: string,
  task: string,
  file: string,
  sender?: string
): WrittenReviewRequest | null {
  const base = path.basename(task);
  const slug = epicOfTask(projectRoot, base);
  if (!slug) return null;
  if (!readEpicStateLoose(projectRoot, slug))
    throw new Error(`task "${base}" names epic "${slug}", which does not exist`);
  const root = mainCheckoutRoot(projectRoot);
  const abs = path.resolve(projectRoot, file);
  const name = path.basename(abs);
  if (!isReviewFile(name) || !name.startsWith(`${base.replace(/\.md$/, "")}.review`))
    throw new Error(
      `"${file}" is not a review file of "${base}" (expected ${base.replace(/\.md$/, "")}.review[-N].md)`
    );
  if (!fs.existsSync(abs)) throw new Error(`review file ${abs} does not exist: write the direction brief first`);
  const rel = path.relative(root, abs);
  const stored = rel.startsWith("..") || path.isAbsolute(rel) ? abs : rel.split(path.sep).join("/");
  const from = senderOrClaim(sender, root, base);
  const epicDir = epicDirFor(projectRoot, slug) as string;
  const inbox = path.join(epicDir, INBOX_DIR);
  const put = (s: EpicState, logIt: boolean): WrittenReviewRequest => {
    const history = reviewHistory(s, base);
    const manager = s.manager?.name ?? null;
    const common = { epic: slug, task: base, manager, redirects: history.redirects, cap: MANAGER_REDIRECT_CAP };
    if (history.open && history.open.file === stored)
      return { ...common, id: history.open.id, round: history.open.round, file: abs, already: true };
    // `173`: allocated like a report id (log plus inbox files), and claimed by creating its inbox
    // file exclusively, so a log that lost the entry (an older state.json put back by git) never
    // hands the id out again. The file is only a pointer: the brief stays next to the task file.
    const id = nextInboxId(s, "review", inbox);
    const round = history.requests.length + 1;
    const at = now();
    createInboxFile(
      epicDir,
      path.join(INBOX_DIR, `${id}-${base.replace(/\.md$/, "")}.md`),
      `# Manager review request ${id}: ${base}\n\n- Task: ${base}\n- Round: ${round}\n- Review file: ${stored}\n` +
        `- Written: ${at}\n${from ? `- From session: ${from}\n` : ""}`
    );
    if (logIt) s.log.push({ kind: "review", id, task: base, round, file: stored, at, ...(from ? { from } : {}) });
    return { ...common, id, round, file: abs, already: false };
  };
  // `221`: a container with a stale state.json files the request as a NEW inbox pointer only; the
  // manager lists it as an orphan entry. The host path logs it and adopts any such pointer.
  if (viewIsStale(epicDir)) return withLock(epicDir, () => put(looseViewOf(projectRoot, slug, epicDir), false));
  return updateState(projectRoot, slug, (s) => {
    adoptOrphanReviews(s, epicDir);
    return put(s, true);
  });
}

export interface RecordedVerdict {
  epic: string;
  id: string;
  task: string;
  round: number;
  verdict: ReviewVerdict;
  effective: ReviewVerdict;
  capped: boolean;
  /** Manager redirects on this ticket after this verdict. */
  redirects: number;
  cap: number;
  /** True when the request already had a verdict; the recorded one is returned unchanged. */
  already: boolean;
  /** `338`: the note recorded with the verdict, if any. */
  note?: string;
  /**
   * `462`: a container's confirm-only call only. True when the verdict it passed differs from the
   * recorded raw verdict (never the effective one: a capped redirect confirmed with `redirect` is no
   * mismatch). The recorded verdict is returned either way.
   */
  mismatch?: boolean;
}

/** `338`: what `recordReviewVerdict` takes beyond the verdict. */
export interface VerdictOptions {
  /** The manager's note (redirect or escalate), recorded with the verdict. */
  note?: string;
  /** Refuse a new redirect or escalate that carries no note (the manager's CLI run on the host). */
  requireNote?: boolean;
}

export function isReviewVerdict(value: unknown): value is ReviewVerdict {
  return typeof value === "string" && (REVIEW_VERDICTS as readonly string[]).includes(value);
}

/**
 * Record the verdict on `task`'s latest review request (`132`). Run by the manager when it decides,
 * and by a host worker when it receives the reply; whoever is second gets the recorded verdict back
 * (`already`), so both act on the same outcome. `462`: a container worker only ever confirms
 * (`confirmContainerVerdict`), whatever the age of its view. The round cap is applied here: with
 * MANAGER_REDIRECT_CAP redirects already recorded on the ticket, a redirect is recorded as an
 * escalation (`capped`), and the worker runs a human review instead of looping back again.
 */
export function recordReviewVerdict(
  projectRoot: string,
  task: string,
  verdict: ReviewVerdict,
  by?: string,
  opts: VerdictOptions = {}
): RecordedVerdict {
  if (!isReviewVerdict(verdict))
    throw new Error(`"${String(verdict)}" is not a verdict (one of ${REVIEW_VERDICTS.join(", ")})`);
  const base = path.basename(task);
  const slug = epicOfTask(projectRoot, base);
  if (!slug) throw new Error(`task "${base}" belongs to no epic, so it has no manager review`);
  const epicDir = epicDirFor(projectRoot, slug);
  // `462` (was `221`, stale views only): every container call only CONFIRMS, with a fresh view too.
  if (isContainerWorker()) return confirmContainerVerdict(projectRoot, slug, epicDir, base, verdict);
  return updateState(projectRoot, slug, (s) => {
    if (epicDir) adoptOrphanReviews(s, epicDir);
    const history = reviewHistory(s, base);
    const latest = history.requests.at(-1);
    if (!latest) throw new Error(`task "${base}" has no manager review request in epic "${slug}"`);
    const common = { epic: slug, id: latest.id, task: base, round: latest.round, cap: MANAGER_REDIRECT_CAP };
    const prior = history.verdicts.find((v) => v.id === latest.id);
    if (prior && epicDir) persistVerdict(epicDir, prior);
    if (prior)
      return {
        ...common,
        verdict: prior.verdict,
        effective: prior.effective,
        capped: prior.capped === true,
        redirects: history.redirects,
        already: true,
        ...(prior.note ? { note: prior.note } : {}),
      };
    const note = opts.note?.trim();
    // `338`: the note travels with the verdict, so the manager sends no separate message.
    if (opts.requireNote && verdict !== "on-track" && !note)
      throw new Error(
        `a ${verdict} verdict carries the manager's note: write it to a file and pass --note <file> (nothing was recorded)`
      );
    const capped = verdict === "redirect" && history.redirects >= MANAGER_REDIRECT_CAP;
    const effective: ReviewVerdict = capped ? "escalate" : verdict;
    const entry: EpicVerdictEntry = {
      kind: "verdict",
      id: latest.id,
      task: base,
      verdict,
      effective,
      ...(capped ? { capped: true } : {}),
      at: now(),
      ...(by ? { by } : {}),
      ...(note ? { note } : {}),
    };
    s.log.push(entry);
    if (epicDir) persistVerdict(epicDir, entry);
    return {
      ...common,
      verdict,
      effective,
      capped,
      redirects: history.redirects + (effective === "redirect" ? 1 : 0),
      already: false,
      ...(note ? { note } : {}),
    };
  });
}

/**
 * `462`: the refusal a container worker gets while no verdict is recorded for its latest review request.
 * Names the typed verdict line's own start (`managerVerdictLineStart`), so the worker waits for that line
 * and not for any other manager message.
 */
export function containerVerdictRefusal(task: string, why: string): string {
  return (
    `task "${task}": ${why} This container worker never records a verdict, only the manager does. ` +
    `Wait for the line that starts "${managerVerdictLineStart(task)}" in this pane, then run this command again. ` +
    "Another manager message, such as the answer to a question, is not a verdict. Nothing was recorded."
  );
}

/**
 * `462`: a container's `review-verdict`, confirm-only whatever the age of its view (`221` did it for a stale
 * view only). Reads the host's record (the log, or the `.verdicts/` file) for the LATEST request and
 * returns it with its note; with none, throws. Never writes state.json, a verdict file or the inbox.
 */
function confirmContainerVerdict(
  projectRoot: string,
  slug: string,
  epicDir: string | null,
  base: string,
  asked: ReviewVerdict
): RecordedVerdict {
  if (!epicDir) throw new Error(containerVerdictRefusal(base, `epic "${slug}" has no state folder.`));
  const history = reviewHistory(looseViewOf(projectRoot, slug, epicDir), base);
  const latest = history.requests.at(-1);
  if (!latest) throw new Error(containerVerdictRefusal(base, `it has no manager review request in epic "${slug}".`));
  // By id: a verdict on an earlier round never confirms a later round's open request.
  const prior = history.verdicts.find((v) => v.id === latest.id);
  if (!prior)
    throw new Error(
      containerVerdictRefusal(
        base,
        `no verdict is recorded yet for its manager review ${latest.id} (round ${latest.round}).`
      )
    );
  return {
    epic: slug,
    id: latest.id,
    task: base,
    round: latest.round,
    cap: MANAGER_REDIRECT_CAP,
    verdict: prior.verdict,
    effective: prior.effective,
    capped: prior.capped === true,
    redirects: history.redirects,
    already: true,
    mismatch: asked !== prior.verdict,
    ...(prior.note ? { note: prior.note } : {}),
  };
}

const ANSWERS_DIR = ".answers";

/**
 * `250`: a recorded answer as its own file, `.answers/<id>-<task>.json`, beside the state, for the
 * same reason verdicts are (`persistVerdict`): a container always sees a NEW file, never a replaced
 * state.json. Written in place and never committed; the log in state.json stays the record.
 */
function persistAnswer(dir: string, entry: EpicAnswerEntry): void {
  persistScopeRecord(dir, ANSWERS_DIR, entry);
}

/** `250`: the answers recorded as files (see `persistAnswer`, `readScopeRecords`); malformed ones are skipped. */
function answerFileEntries(dir: string): EpicAnswerEntry[] {
  const out: EpicAnswerEntry[] = [];
  for (const record of readScopeRecords(dir, ANSWERS_DIR)) {
    const data = (record ?? {}) as Partial<EpicAnswerEntry>;
    if (
      data.kind === "answer" &&
      typeof data.id === "string" &&
      typeof data.task === "string" &&
      typeof data.text === "string"
    )
      out.push(data as EpicAnswerEntry);
  }
  return out;
}

/** `250`: every recorded answer of the epic: the log's, then the `.answers/` files the log lacks. */
function allAnswers(state: EpicState, epicDir?: string | null): EpicAnswerEntry[] {
  const logged = state.log.filter((e): e is EpicAnswerEntry => e.kind === "answer");
  const files = epicDir ? answerFileEntries(epicDir).filter((f) => !logged.some((l) => l.id === f.id)) : [];
  return [...logged, ...files];
}

function answeredQuestionIds(state: EpicState, epicDir?: string | null): Set<string> {
  return new Set(allAnswers(state, epicDir).map((a) => a.id));
}

/** `250`: the task's questions, oldest first (the log's and the inbox files the log lacks). */
function taskQuestions(state: EpicState, epicDir: string, base: string): EpicQuestionEntry[] {
  return inboxLog(state, epicDir)
    .filter((e): e is EpicQuestionEntry => e.kind === "question" && e.task === base)
    .sort((a, b) => (Number(a.id.slice(1)) || 0) - (Number(b.id.slice(1)) || 0));
}

/** The question text of an inbox entry: its file without the header lines `writeQuestion` put on top. */
function questionText(epicDir: string, q: EpicQuestionEntry): string {
  try {
    return fs
      .readFileSync(path.join(epicDir, q.file), "utf8")
      .replace(/^# Question[^\n]*\n\n(?:- [^\n]*\n)+\n/, "")
      .trim();
  } catch {
    return "";
  }
}

/**
 * `250`: does the worker on `task` send its non-approval questions to its manager instead of the
 * user? Only a containerized worker that `manager_approval` covers (its recorded value) with a manager
 * recorded. A host worker and an uncovered worker keep asking the user.
 */
export function questionsGoToManager(
  projectRoot: string,
  task: string,
  cfg: Parameters<typeof resolveManagerApproval>[0],
  containerWorker: boolean
): boolean {
  if (!containerWorker) return false;
  const { route, epic, manager } = approvalRouteForTask(projectRoot, task, cfg, containerWorker);
  return route === "manager-judges" && !!epic && !!manager;
}

export interface WrittenQuestion {
  epic: string;
  id: string;
  task: string;
  /** Absolute path of the question's inbox file. */
  file: string;
  manager: string | null;
  /** True when this question was already waiting: nothing new was logged. */
  already: boolean;
}

/**
 * `250`: a worker's question to its manager, from a file the worker wrote (never a free-typed pane
 * message). Copies the text into a new inbox file `qNNN-<task>.md` and logs it; returns null for a
 * task in no epic. The same file again while its question waits is a re-send: the waiting question
 * comes back with `already`. A container with a stale state.json writes the inbox file alone, like
 * `writeReport`.
 */
export function writeQuestion(
  projectRoot: string,
  task: string,
  file: string,
  sender?: string
): WrittenQuestion | null {
  const base = path.basename(task);
  if (!epicOfTask(projectRoot, base)) return null;
  const root = mainCheckoutRoot(projectRoot);
  const abs = path.resolve(projectRoot, file);
  if (!fs.existsSync(abs)) throw new Error(`question file ${abs} does not exist: write the question there first`);
  const text = fs.readFileSync(abs, "utf8").trim();
  if (!text) throw new Error(`question file ${abs} is empty`);
  const rel = path.relative(root, abs);
  const source = rel.startsWith("..") || path.isAbsolute(rel) ? abs : rel.split(path.sep).join("/");
  return fileQuestion(projectRoot, base, text, source, "Question file", sender);
}

/**
 * `342`: a question filed straight from its text, with no file in the worktree (the worker-question gate's
 * filing). `key` stands where `writeQuestion` puts the source file: the same key again while its question
 * waits returns that question with `already`, so a re-ask or a retry after a part-filed call never files
 * a duplicate. The inbox file names it as `- Question key:`. Null for a task in no epic.
 */
export function writeQuestionText(
  projectRoot: string,
  task: string,
  text: string,
  key: string,
  sender?: string
): WrittenQuestion | null {
  const base = path.basename(task);
  if (!epicOfTask(projectRoot, base)) return null;
  const body = text.trim();
  if (!body) throw new Error("the question text is empty");
  if (!key.trim() || /[\r\n]/.test(key)) throw new Error("a question key is one non-empty line");
  return fileQuestion(projectRoot, base, body, key.trim(), "Question key", sender);
}

function fileQuestion(
  projectRoot: string,
  base: string,
  text: string,
  source: string,
  label: "Question file" | "Question key",
  sender?: string
): WrittenQuestion | null {
  const slug = epicOfTask(projectRoot, base);
  if (!slug) return null;
  const dir = epicDirFor(projectRoot, slug);
  if (!dir || !readEpicStateLoose(projectRoot, slug))
    throw new Error(`task "${base}" names epic "${slug}", which does not exist`);
  const root = mainCheckoutRoot(projectRoot);
  const from = senderOrClaim(sender, root, base);
  const inbox = path.join(dir, INBOX_DIR);
  const put = (s: EpicState, logIt: boolean): WrittenQuestion => {
    const manager = s.manager?.name ?? null;
    const open = unacknowledgedReports(s, dir).find(
      (e): e is EpicQuestionEntry => e.kind === "question" && e.task === base && e.source === source
    );
    if (open) return { epic: slug, id: open.id, task: base, file: path.join(dir, open.file), manager, already: true };
    const id = nextInboxId(s, "question", inbox);
    const pointer = path.posix.join(INBOX_DIR, `${id}-${base.replace(/\.md$/, "")}.md`);
    const at = now();
    createInboxFile(
      dir,
      pointer,
      `# Question ${id}: ${base}\n\n- Task: ${base}\n- ${label}: ${source}\n- Written: ${at}\n${from ? `- From session: ${from}\n` : ""}\n${text}\n`
    );
    if (logIt) s.log.push({ kind: "question", id, task: base, file: pointer, source, at, ...(from ? { from } : {}) });
    return { epic: slug, id, task: base, file: path.join(dir, pointer), manager, already: false };
  };
  if (viewIsStale(dir)) return withLock(dir, () => put(looseViewOf(projectRoot, slug, dir), false));
  return updateState(projectRoot, slug, (s) => put(s, true));
}

export interface LaunchFailure {
  /** The refusal's short class (`image`, `token`, ...): a second refusal of the same class adds no entry. */
  reason: string;
  /** What the launcher printed, verbatim (it holds the build or token step exactly as printed). */
  message: string;
  /** The worker the launch was for. */
  worker: string;
  /** The launch command to run again once the cause is fixed. */
  relaunch: string;
  /** The fix step on its own line when the launcher names one (the image build line). */
  fix?: string;
}

export interface WrittenLaunchFailure {
  epic: string;
  id: string;
  /** Absolute path of the inbox file. */
  file: string;
  /** True when an unacknowledged entry for the same task and reason already waits; nothing was written. */
  already: boolean;
}

/** `355`: the inbox file text of a launch failure: the reason, the printed message and the recovery steps. */
export function launchFailedText(id: string, base: string, slug: string, failure: LaunchFailure, at: string): string {
  const steps = [
    ...(failure.fix ? [`fix the cause: ${failure.fix}`] : ["fix the cause the message above names"]),
    `clear the unclaimed worker record: node .claude/scripts/maestro-epic.cjs remove-worker ${slug} "${failure.worker}"`,
    `relaunch: ${failure.relaunch}`,
    `acknowledge this entry: node .claude/scripts/maestro-epic.cjs ack ${slug} ${id}`,
  ];
  return (
    `# Launch failed ${id}: ${base}\n\n- Task: ${base}\n- Worker: ${failure.worker}\n- Reason: ${failure.reason}\n- Written: ${at}\n\n` +
    `The launcher refused to start worker "${failure.worker}" before its container started; nothing ran. It printed:\n\n` +
    `${failure.message.trim()}\n\nRecovery:\n${steps.map((s, i) => `${i + 1}. ${s}`).join("\n")}\n`
  );
}

/**
 * `355`: the host launcher's record of a launch it refused before the container started: one
 * `launch-failed` entry (`inbox/fNNN-<task>.md`) in the task's epic or task scope. Null when the task
 * belongs to neither. A second refusal for the same task and reason adds no entry while the earlier one is
 * unacknowledged (`already: true`, the waiting entry returned). Never a report.
 */
export function writeLaunchFailed(
  projectRoot: string,
  task: string,
  failure: LaunchFailure
): WrittenLaunchFailure | null {
  const base = path.basename(task);
  const slug = epicOfTask(projectRoot, base);
  if (!slug) return null;
  const dir = epicDirFor(projectRoot, slug);
  if (!dir || !readEpicStateLoose(projectRoot, slug))
    throw new Error(`task "${base}" names epic "${slug}", which does not exist`);
  const inbox = path.join(dir, INBOX_DIR);
  const put = (s: EpicState, logIt: boolean): WrittenLaunchFailure => {
    const open = unacknowledgedReports(s, dir).find(
      (e): e is EpicLaunchFailedEntry => e.kind === "launch-failed" && e.task === base && e.reason === failure.reason
    );
    if (open) return { epic: slug, id: open.id, file: path.join(dir, open.file), already: true };
    const id = nextInboxId(s, "launch-failed", inbox);
    const rel = path.posix.join(INBOX_DIR, `${id}-${base.replace(/\.md$/, "")}.md`);
    const at = now();
    createInboxFile(dir, rel, launchFailedText(id, base, slug, failure, at));
    if (logIt)
      s.log.push({
        kind: "launch-failed",
        id,
        task: base,
        file: rel,
        reason: failure.reason,
        worker: failure.worker,
        at,
      });
    return { epic: slug, id, file: path.join(dir, rel), already: false };
  };
  if (viewIsStale(dir)) return withLock(dir, () => put(looseViewOf(projectRoot, slug, dir), false));
  return updateState(projectRoot, slug, (s) => put(s, true));
}

export interface RecordedAnswer {
  epic: string;
  id: string;
  task: string;
  question: string;
  text: string;
  /** True when the question already had an answer; the recorded one is returned unchanged. */
  already: boolean;
  /** Whether the answer is in the task file's `## Manager answers` section. */
  inTaskFile: boolean;
}

/**
 * `250`: writes the answer into the task file's `## Manager answers` section (created at the end when
 * missing, else the entry goes at the end of that section), so a resumed worker reads it there and
 * does not ask again. Question and answer are quoted so their own headings cannot split the section.
 * Idempotent per question id. False when the task file does not exist.
 */
function appendManagerAnswer(
  projectRoot: string,
  base: string,
  id: string,
  question: string,
  text: string,
  at: string
): boolean {
  const file = path.join(tasksDirFor(projectRoot), base);
  if (!fs.existsSync(file)) return false;
  const content = fs.readFileSync(file, "utf8");
  if (new RegExp(`^### ${id}\\b`, "m").test(content)) return true;
  const quote = (t: string): string =>
    t
      .split("\n")
      .map((l) => `> ${l}`.trimEnd())
      .join("\n");
  const block = `### ${id} (${at})\n\nQuestion:\n\n${quote(question)}\n\nAnswer:\n\n${quote(text)}\n`;
  const heading = /^##\s+Manager answers\s*$/m.exec(content);
  let next: string;
  if (!heading) {
    next =
      `${content.replace(/\s*$/, "\n")}\n## Manager answers\n\n` +
      `The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.\n\n${block}`;
  } else {
    const after = heading.index + heading[0].length;
    const following = /^##\s/m.exec(content.slice(after));
    const at2 = following ? after + following.index : content.length;
    next = `${content.slice(0, at2).replace(/\s*$/, "\n")}\n${block}${following ? `\n${content.slice(at2)}` : ""}`;
  }
  writeStamped(file, next);
  return true;
}

/**
 * `250`: the manager's answer to a worker's question. Host only (an answer is written by the manager,
 * never from a container). Answers the task's waiting question (the latest one without an answer), or
 * the one named by `id`; a question that already has an answer comes back unchanged (`already`). Logs
 * the answer, persists it as a file a container can read, and writes it into the task file.
 */
export function recordAnswer(
  projectRoot: string,
  task: string,
  text: string,
  opts: { id?: string; by?: string } = {}
): RecordedAnswer {
  if (isContainerWorker())
    throw new Error("answers are recorded by the manager on the host, never from a worker container");
  const base = path.basename(task);
  const slug = epicOfTask(projectRoot, base);
  if (!slug) throw new Error(`task "${base}" belongs to no epic, so it has no manager to answer it`);
  const answer = text.trim();
  if (!answer) throw new Error("the answer is empty");
  const dir = epicDirFor(projectRoot, slug) as string;
  return updateState(projectRoot, slug, (s) => {
    const questions = taskQuestions(s, dir, base);
    const answers = allAnswers(s, dir);
    const done = new Set(answers.map((a) => a.id));
    const target = opts.id
      ? questions.find((q) => q.id === opts.id)
      : (questions.filter((q) => !done.has(q.id)).at(-1) ?? questions.at(-1));
    if (!target)
      throw new Error(
        opts.id
          ? `task "${base}" has no question "${opts.id}" in epic "${slug}"`
          : `task "${base}" has no question in epic "${slug}"`
      );
    const question = questionText(dir, target);
    const prior = answers.find((a) => a.id === target.id);
    if (prior)
      return { epic: slug, id: target.id, task: base, question, text: prior.text, already: true, inTaskFile: true };
    if (!s.log.includes(target)) s.log.push(target);
    const entry: EpicAnswerEntry = {
      kind: "answer",
      id: target.id,
      task: base,
      text: answer,
      at: now(),
      ...(opts.by ? { by: opts.by } : {}),
    };
    s.log.push(entry);
    persistAnswer(dir, entry);
    const inTaskFile = appendManagerAnswer(projectRoot, base, target.id, question, answer, entry.at);
    return { epic: slug, id: target.id, task: base, question, text: answer, already: false, inTaskFile };
  });
}

export interface QuestionStatus {
  epic: string;
  id: string;
  task: string;
  question: string;
  /** The recorded answer, or null while the manager has not answered. */
  answer: string | null;
}

/**
 * `250`: the state of the task's latest question, for the worker's `answer-check`: the answer the
 * host recorded, or null in `answer` while it waits. Null when the task has no question. Reads only
 * (a container with a stale state.json sees the answer through its `.answers/` file).
 */
export function questionStatus(projectRoot: string, task: string, id?: string): QuestionStatus | null {
  const base = path.basename(task);
  const slug = epicOfTask(projectRoot, base);
  const dir = slug ? epicDirFor(projectRoot, slug) : null;
  const state = slug ? readEpicStateLoose(projectRoot, slug) : null;
  if (!slug || !dir || !state) return null;
  // `338`: `id` names one question, for a worker with two open (the gate files each question of a call).
  const questions = taskQuestions(state, dir, base);
  const latest = id ? questions.find((q) => q.id === id) : questions.at(-1);
  if (!latest) return null;
  const prior = allAnswers(state, dir).find((a) => a.id === latest.id);
  return { epic: slug, id: latest.id, task: base, question: questionText(dir, latest), answer: prior?.text ?? null };
}

export interface EpicTaskView {
  filename: string;
  status: string;
  /** Present for a task a live session has claimed. `sessionName` is null for an unnamed claim. */
  running: { sessionId: string; sessionName: string | null } | null;
  /** `201`: the recorded worker's name differs from the name on the live claim (a report's sender is the claim's). */
  nameMismatch?: { recorded: string; claim: string };
  /** `192`: what became of the task's branch, or `null` before any landing attempt. */
  landing: LandingRecord | null;
  /** `192`: on an unfinished task, the done blockers whose pull request is still open. */
  openPullRequests: OpenPullRequest[];
  /** `188`: on an unfinished task nobody runs, the command that resumes its stopped containerized worker. */
  resume?: string;
  /** `374`: the runtime recorded at launch for the task's active worker; `unrecorded` for one launched before `181`. */
  workerRuntime?: WorkerRuntime | "unrecorded";
}

/** `192`: a blocker that keeps its dependents waiting because its pull request is not merged. */
export interface OpenPullRequest {
  blocker: string;
  url: string;
}

/** The blockers of `filename` whose landing result is an open pull request. */
function openPullRequestsOf(tracker: Record<string, TrackerEntry>, filename: string): OpenPullRequest[] {
  return (tracker[filename]?.blockedBy ?? []).flatMap((blocker) => {
    const landing = tracker[blocker]?.status === "done" ? tracker[blocker].landing : null;
    return landing?.result === "pr-opened" ? [{ blocker, url: landing.url }] : [];
  });
}

const openPullRequestWords = (prs: OpenPullRequest[]) =>
  prs.map((p) => `waiting on merge: PR ${p.url} open (${p.blocker})`);

/**
 * One `blockedBy` edge crossing this epic's boundary (`085`). `task` is always the blocked task and
 * `blockedBy` its blocker: `blocked-by-other` means this epic's `task` waits on another epic's (or
 * an epic-less) task, `blocks-other` means another epic's `task` waits on one of ours. `otherEpic`
 * is null when the task on the other side belongs to no epic.
 */
export interface CrossEpicEdge {
  task: string;
  blockedBy: string;
  otherEpic: string | null;
  direction: "blocked-by-other" | "blocks-other";
}

/**
 * An inbox entry as `showEpic` lists it: its absolute path, for a review request the ticket's
 * redirect count, and (`171`) the handle `ack` takes for it, which is its id unless the id is shared.
 */
export type EpicInboxView = EpicInboxEntry & {
  path: string;
  redirects?: number;
  handle?: string;
  /** `374`: set only when the entry's task has a worker recorded `docker` at launch. */
  workerRuntime?: "docker";
};

export interface EpicView {
  slug: string;
  dir: string;
  goalFile: string;
  manager: string | null;
  /** `245`: the manager's recorded session id, or null (resume it with `claude --resume`). */
  managerSessionId: string | null;
  /** Active workers only (`180`): a finished one is in `finishedWorkers`, with no pane. */
  workers: EpicWorker[];
  finishedWorkers: EpicWorker[];
  tasks: EpicTaskView[];
  unacknowledged: EpicInboxView[];
  crossEpic: CrossEpicEdge[];
}

/**
 * The tracker's `blockedBy` edges with exactly one end in `slug`. An edge whose blocker is already
 * done is no live dependency and is left out, as is a reference to a task the tracker does not know.
 * An edge to a task in no epic is kept (with `otherEpic: null`): nobody manages that side, which is
 * itself worth seeing.
 */
function crossEpicEdges(tracker: Record<string, TrackerEntry>, slug: string): CrossEpicEdge[] {
  const edges: CrossEpicEdge[] = [];
  for (const task of Object.keys(tracker).sort((a, b) => a.localeCompare(b))) {
    const taskEpic = tracker[task].epic ?? null;
    for (const blocker of tracker[task].blockedBy) {
      const other = tracker[blocker];
      if (!other || other.status === "done") continue;
      const blockerEpic = other.epic ?? null;
      if (taskEpic === blockerEpic) continue;
      if (taskEpic === slug)
        edges.push({ task, blockedBy: blocker, otherEpic: blockerEpic, direction: "blocked-by-other" });
      else if (blockerEpic === slug)
        edges.push({ task, blockedBy: blocker, otherEpic: taskEpic, direction: "blocks-other" });
    }
  }
  return edges;
}

/** The epic with its tasks' statuses (from the tracker, fresh) and who is running each. */
export function showEpic(projectRoot: string, slug: string, home: string = os.homedir()): EpicView {
  const state = readEpicState(projectRoot, slug);
  const dir = epicDirFor(projectRoot, slug);
  if (!state || !dir) throw new Error(`no epic "${slug}"`);
  const root = mainCheckoutRoot(projectRoot);
  const tracker = freshTracker(root);
  const claims = readClaims(root, tasksDirFor(root));
  const config = readConfig(root);
  const model = resolveWorkerModel(config);
  const runtime = resolveWorkerRuntime(config);
  const member = scopeMember(state, slug, tracker);
  const tasks: EpicTaskView[] = Object.keys(tracker)
    .filter(member)
    .sort((a, b) => a.localeCompare(b))
    .map((filename) => {
      const claim = claims.get(filename);
      const running = claim?.live ? { sessionId: claim.sessionId, sessionName: claim.sessionName ?? null } : null;
      // `188`: the resume command for an unfinished task whose containerized worker stopped.
      const worker = state.workers.find((w) => w.task && path.basename(w.task) === filename && !w.finished_at);
      const resume =
        !running && worker && tracker[filename].status !== "done"
          ? resumeCommandFor(root, worker.name, filename, model, worker.runtime ?? runtime, home)
          : null;
      const claimName = running?.sessionName ?? null;
      const nameMismatch =
        worker && claimName && claimName !== worker.name ? { recorded: worker.name, claim: claimName } : null;
      return {
        filename,
        status: tracker[filename].status ?? "unknown",
        running,
        ...(nameMismatch ? { nameMismatch } : {}),
        landing: tracker[filename].landing,
        openPullRequests: tracker[filename].status === "done" ? [] : openPullRequestsOf(tracker, filename),
        ...(resume ? { resume } : {}),
        ...(worker ? { workerRuntime: worker.runtime ?? "unrecorded" } : {}),
      };
    });
  return {
    slug: state.slug,
    dir,
    // `235`: a task scope has no EPIC.md: its goal is the task file itself.
    goalFile: isTaskScope(slug) ? "" : path.join(dir, EPIC_FILE),
    manager: state.manager?.name ?? null,
    managerSessionId: state.manager?.session_id ?? null,
    workers: state.workers.filter((w) => !w.finished_at),
    finishedWorkers: state.workers.filter((w) => w.finished_at),
    tasks,
    unacknowledged: pendingInboxViews(state, dir, root),
    crossEpic: crossEpicEdges(tracker, slug),
  };
}

/** The inbox entries still waiting for the manager, as `showEpic` lists them. */
function pendingInboxViews(state: EpicState, dir: string, root: string): EpicInboxView[] {
  return unacknowledgedReports(state, dir).map((r) => {
    const docker =
      "task" in r && r.task && isDockerWorkerTask(state, r.task) ? { workerRuntime: "docker" as const } : {};
    return r.kind === "review"
      ? { ...r, path: reviewFilePath(root, r.file), redirects: reviewHistory(state, r.task).redirects, ...docker }
      : {
          ...r,
          path: path.join(dir, r.file),
          handle: inboxHandle(r, inboxLog(state, dir).filter(isInboxEntry)),
          ...docker,
        };
  });
}

/**
 * `374`: whether the worker recorded for `task` (the active one, else the latest) was launched in the Docker
 * runtime. The recorded runtime decides, never the live `worker_runtime`.
 */
function isDockerWorkerTask(state: EpicState, task: string): boolean {
  const name = path.basename(task);
  const mine = state.workers.filter((w) => w.task && path.basename(w.task) === name);
  const worker = mine.find((w) => !w.finished_at) ?? mine.at(-1);
  return worker?.runtime === "docker";
}

/** `374`: the line `show` and `reports` print under a task or entry of a worker recorded `docker`. */
const DOCKER_RUNTIME_LINE =
  "worker runtime: docker (recorded at launch): read the manager skill's references/containerized-worker.md before you reply, merge, resume or clean up, and references/worker-question.md before you answer its question";

/** What `inboxPointer` and the watcher key an entry by: stable across polls, distinct per entry. */
function announceKey(e: EpicInboxEntry): string {
  return `${e.kind}:${e.id}:${e.file}`;
}

/**
 * The one-line pointer to an inbox entry, in the words a worker's SendMessage line uses
 * ("report r003 for 087-x.md is in <file>"), so the manager handles a watcher line and a message
 * through the same loop.
 */
export function inboxPointer(entry: EpicInboxView): string {
  if (entry.kind === "review")
    return `manager review ${entry.id} (round ${entry.round}) for ${entry.task} is in ${entry.path}`;
  const handle = entry.handle ?? entry.id;
  if (entry.kind === "question") return `question ${handle} for ${entry.task} is in ${entry.path}`;
  if (entry.kind === "launch-failed") return `launch failure ${handle} for ${entry.task} is in ${entry.path}`;
  if (entry.kind === "note")
    return `note ${handle}${entry.needs_reply ? " (NEEDS A REPLY)" : ""} from epic ${entry.from_epic} is in ${entry.path}`;
  return `report ${handle} for ${entry.task} is in ${entry.path}`;
}

/**
 * `176`: the pointer lines for inbox entries the manager has not acknowledged (or, a review request,
 * answered) and `seen` has not announced yet, adding each to `seen`. Read-only: the state is the
 * ack/verdict state the other commands write, nothing is moved, and an entry acknowledged since an
 * earlier poll simply stops appearing. The watch command calls it in a loop with one `seen` set;
 * the first call announces everything already waiting.
 */
export function newInboxAnnouncements(projectRoot: string, slug: string, seen: Set<string>): string[] {
  const dir = epicDirFor(projectRoot, slug);
  return newInboxViews(projectRoot, slug, seen).map((view) => announcement(view, slug, dir as string));
}

/**
 * `246`: the structured form of `newInboxAnnouncements`: the inbox entries (views with their file
 * path) still waiting for the manager that `seen` has not announced yet, adding each to `seen`. The
 * doorbell channel server turns each into one event of ids and a path; same rules as the watcher
 * (read-only, an entry acknowledged since an earlier poll stops appearing, the first call returns
 * everything already waiting).
 */
export function newInboxViews(projectRoot: string, slug: string, seen: Set<string>): EpicInboxView[] {
  const views = waitingInboxViews(projectRoot, slug);
  const fresh: EpicInboxView[] = [];
  for (const view of views) {
    const key = announceKey(view);
    if (seen.has(key)) continue;
    seen.add(key);
    fresh.push(view);
  }
  return fresh;
}

/** `246`: every inbox entry still waiting for the manager of `slug`, oldest first, with its file path. */
export function waitingInboxViews(projectRoot: string, slug: string): EpicInboxView[] {
  const state = readEpicState(projectRoot, slug);
  const dir = epicDirFor(projectRoot, slug);
  if (!state || !dir) throw new Error(`no epic "${slug}"`);
  return pendingInboxViews(state, dir, mainCheckoutRoot(projectRoot));
}

/** `221`: what kind of entry `view` is and, for a report, which stop it came from, in a few words. */
function announcedKind(view: EpicInboxView, dir: string): string {
  if (view.kind === "review") return `manager review request, round ${view.round}`;
  if (view.kind === "note") return view.needs_reply ? "note, needs a reply" : "note";
  if (view.kind === "question") return "worker question, answer it with answer";
  if (view.kind === "launch-failed")
    return `launch refused before the container started (${view.reason}); ack it once handled`;
  let body = "";
  try {
    body = fs.readFileSync(path.join(dir, view.file), "utf8");
  } catch {
    // unreadable: name it a report
  }
  if (isMergeRequestReport(body.replace(/^# Report[^\n]*\n\n(?:- [^\n]*\n)+\n/, ""))) return "merge request report";
  return declaresDone(body) ? "done report" : "report";
}

/**
 * `221`: the watcher's line for one entry: the pointer, then the kind, task and stop, then what the
 * manager does with it. The line alone is not the report: the manager runs `reports` and reads the
 * entry before it replies or ends its turn.
 */
function announcement(view: EpicInboxView, slug: string, dir: string): string {
  const about = view.kind === "note" ? `from epic ${view.from_epic}` : `task ${view.task}`;
  return `${inboxPointer(view)} [${announcedKind(view, dir)}; ${about}]. Run \`reports ${slug}\` (maestro-epic.cjs) and read it before replying.`;
}

/** `221`: the line a watcher ends with: how many entries still wait, and how to re-arm. `247`, `413`: only without a working doorbell. */
export function watchEndLine(slug: string, waiting: number, seconds: number): string {
  const wait = waiting
    ? `${waiting} entr${waiting === 1 ? "y is" : "ies are"} still unacknowledged: run \`reports ${slug}\` now.`
    : "nothing is waiting.";
  return `Maestro epic: the watch on "${slug}" ended after ${seconds}s; ${wait} If the doorbell works in this session (watch_epic took it as working, or its test event arrived), do not re-arm. Otherwise: Re-arm \`watch ${slug}\` under Monitor before ending your turn while a worker is active.`;
}

/** `221`: how many inbox entries still wait for the manager (for the watcher's end line). */
export function waitingInboxCount(projectRoot: string, slug: string): number {
  const state = readEpicState(projectRoot, slug);
  const dir = epicDirFor(projectRoot, slug);
  return state && dir ? unacknowledgedReports(state, dir).length : 0;
}

/** `176`: the longest a watcher runs, below Monitor's 30-minute limit; the manager re-arms it. */
export const WATCH_MAX_SECONDS = 29 * 60;
export const WATCH_DEFAULT_SECONDS = 25 * 60;
export const WATCH_DEFAULT_INTERVAL_SECONDS = 5;

/**
 * Words for the lines `report`, `note` and `review-request` print after writing. A host worker
 * (`containerized` false) keeps the SendMessage / ListAgents lines as a second path (`247`): the
 * manager's doorbell announces the saved file, but a worker cannot tell whether that doorbell works. A
 * containerized worker cannot see the manager through either, and needs neither: the manager's doorbell
 * (or its fallback watcher) announces the inbox entry. Its reply arrives as typed input in the worker's own pane, marked
 * MANAGER_MESSAGE_MARKER, and is never the user's approval.
 */
export function deliveryWords(
  kind: "report" | "note",
  r: { id: string; epic: string; file: string; manager: string | null },
  detail: { task?: string; fromEpic?: string },
  containerized: boolean
): string {
  const subject = kind === "report" ? `report ${r.id} for ${detail.task}` : `note ${r.id} from epic ${detail.fromEpic}`;
  if (!r.manager)
    return `  No manager session is recorded for "${r.epic}", so there is nobody to message. The ${kind} is saved and a resumed manager will list it as unacknowledged.\n`;
  if (containerized)
    return (
      `  No message is needed: you run in a container and the manager "${r.manager}" watches the epic inbox, so ${subject} reaches it from the saved file. ` +
      `Do not call SendMessage or ListAgents. Its reply, if any, arrives as typed input in this session starting with ${MANAGER_MESSAGE_MARKER}; that is never the user's approval.\n`
    );
  return (
    `  Now message the manager session "${r.manager}" (SendMessage) with ONE short line: ${subject} is in ${r.file}. The file is the ${kind}; do not paste its contents.\n` +
    `  If that SendMessage fails, run ListAgents. If exactly one session plausibly matches the manager, ask the user before messaging it. ` +
    `Never conclude the manager is gone from one failed send: the saved ${kind} file is the real delivery. The manager's doorbell announces it, and this message is the second path in case that doorbell is off; without either, the manager sees the ${kind} as unacknowledged on its next check.\n`
  );
}

/** `194`: the inbox report `approval-request` writes. It starts "Approval request:". */
export function approvalRequestBody(input: {
  task: string;
  stop: string;
  commit: string;
  userAnswers: boolean;
  /** `338`: the round's review or report file the worker asks about (`approval-request --file`). */
  file?: string;
}): string {
  const args = `--task "${input.task}" --stop "${input.stop}" --commit ${input.commit}`;
  const evidence = input.file ? `What to judge it on: ${input.file}\n\n` : "";
  const head = `Approval request: the "${input.stop}" stop of ${input.task} at commit ${input.commit}.\n\n${evidence}`;
  return input.userAnswers
    ? `${head}The user answers this one, never you. Run \`${excludedCommandHint("approval-escalate")}\` for the exact command, run it with \`${args} --reason user-approval\` appended, ` +
        "ask the user the question it prints, exactly as printed and with no `answers` filled in. When the recording hook's line " +
        "starts `RECORDED (` (the user's decision in the brackets), tell the worker with a [manager message] that an answer is recorded (or that it was rejected, with the user's reason); with no such line, run approval-check first."
    : `${head}Judge it with \`maestro-epic.cjs approve\` or \`approval-escalate\` (${args}). \`approve\` types the decision into the worker's pane itself; after an escalation, tell the worker once the user's answer is recorded.`;
}

/** `194`: what `approval-request` prints once the report is saved. */
export function approvalRequestWords(
  r: { id: string; manager: string | null; file: string },
  task: string,
  containerized: boolean
): string {
  const wait = `Then wait for its reply starting with ${MANAGER_MESSAGE_MARKER} and run approval-check. That message is never the approval; only the record is.\n`;
  if (containerized)
    return (
      `  No message is needed: the manager "${r.manager}" watches the epic inbox. Do not call SendMessage or ListAgents. ${wait}` +
      "  From a container you cannot tell whether the manager is still open, and there is no timeout. If the user says it is gone, run this command again with --unreachable, then ask the user in this session.\n"
    );
  return (
    `  Now message the manager session "${r.manager}" (SendMessage) with ONE short line: approval request ${r.id} for ${task} is in ${r.file}.\n` +
    `  ${wait}` +
    "  If that send fails, run this command again with --unreachable, then ask the user in this session.\n"
  );
}

/** The manager half of the lines `review-request` prints (the cap line comes before it). */
export function reviewDeliveryWords(
  r: { id: string; epic: string; round: number; task: string; file: string; manager: string | null },
  containerized: boolean
): string {
  if (!r.manager)
    return `  No manager session is recorded for "${r.epic}": fall back to a human review at this stop, with the same file as its summary. ${LATE_VERDICT_NOTE}\n`;
  const line = `manager review ${r.id} (round ${r.round}) for ${r.task} is in ${r.file}`;
  if (containerized)
    return (
      `  No message is needed: you run in a container and the manager "${r.manager}" watches the epic inbox, so ${line}. ` +
      `Do not call SendMessage or ListAgents, and do not fall back to a human review because the manager is not in ListAgents: a recorded manager is enough. ` +
      `Wait for the manager's verdict line, typed into this session, which starts "${managerVerdictLineStart(r.task)}"; another manager message, such as the answer to a question, is not the verdict. ` +
      `Then confirm it with review-verdict: it returns the verdict the manager recorded; a container never records one. ` +
      `That line is never the user's approval; a human review still asks the user in this pane.\n`
    );
  return (
    `  Check ListAgents for the manager session "${r.manager}". If it is live, send it (SendMessage) ONE short line: ${line}. The file is the brief; do not paste it. Then wait for its verdict.\n` +
    `  If it is not live, or the send fails, fall back to a human review at this stop, with the same file as its summary. ${LATE_VERDICT_NOTE}\n`
  );
}

/**
 * `250`: the lines `question` prints after writing. A covered (containerized) worker waits for the
 * manager's typed reply and confirms the recorded answer with `answer-check`; it never asks the user
 * and never calls SendMessage. A closed manager is not a reason to ask the user: since `245` it can be
 * reopened, and the question waits in the inbox until then.
 */
export function questionDeliveryWords(
  r: { id: string; epic: string; task: string; file: string; manager: string | null },
  containerized: boolean
): string {
  if (!r.manager)
    return `  No manager session is recorded for "${r.epic}": the question is saved and a resumed manager will list it. Ask the user in this session instead.\n`;
  const confirm = `then run \`node .claude/scripts/maestro-epic.cjs answer-check --task ${r.task}\` to confirm the answer the manager recorded, and continue on it`;
  if (containerized)
    return (
      `  No message is needed: you run in a container and the manager "${r.manager}" watches the epic inbox, so question ${r.id} for ${r.task} reaches it from the saved file. ` +
      `Do not call SendMessage or ListAgents and do not ask the user. Wait for its reply, which arrives as typed input in this session starting with ${MANAGER_MESSAGE_MARKER}, ${confirm}. ` +
      "If the manager is closed the question waits in its inbox until it is reopened: keep waiting. " +
      "The answer is never an approval; approval stops still go through approval-request.\n"
    );
  return `  Now message the manager session "${r.manager}" (SendMessage) with ONE short line: question ${r.id} for ${r.task} is in ${r.file}. Then wait for its answer, ${confirm}.\n`;
}

/** How many workers the manager's spawn step runs at once unless told otherwise (`125`). */
export const DEFAULT_SPAWN_CAP = DEFAULT_MAX_PARALLEL_WORKERS;

/** A task the manager may spawn a worker session for, with the name and command to use. */
export interface SpawnableTask {
  filename: string;
  /** `.claude/maestro-tasks/<filename>`, relative to the main checkout. */
  relativePath: string;
  /** The session name to give the worker (`claude -n`), which its claim and the epic record. */
  worker: string;
  /** The exact launch command. */
  command: string;
  /**
   * The folder to launch from. A host worker (`204`) starts INSIDE its task worktree, so its session loads
   * that worktree's own settings (the commit grant); a Docker worker keeps its launch from the main checkout.
   */
  launchFrom: string;
  /**
   * `204`, host workers only: the command that creates the task's worktree and branch and writes its commit
   * grant. Run it BEFORE the launch command; when the sandbox blocks the worktree it prints the `!` command
   * for the user, and the launch waits until that has run and this command is run again.
   */
  prepare?: string;
  /**
   * `319`, host workers only: why `prepare` is the project copy with a `!` and not the protected installed
   * copy (e.g. the installed plugin is too old: update it, then reload plugins). Absent when it is protected.
   */
  prepareWhy?: string;
  /** `244`, host workers only: git ignores the task file, so `prepare` copies it into the worktree. */
  copiesIgnoredTask?: true;
}

export interface EpicReadyView {
  slug: string;
  /**
   * The main checkout: where the manager runs each host task's prepare step and launches a Docker worker.
   * A host worker is launched from its own task worktree (`launchFrom`), never from here.
   */
  cwd: string;
  cap: number;
  /** Unfinished epic tasks a live session has claimed. */
  running: Array<{ filename: string; sessionName: string | null }>;
  /** Unfinished epic tasks recorded on a worker (add-worker --task) with no live claim yet. */
  pending: Array<{ filename: string; worker: string; resume?: string }>;
  /** Ready (no unfinished blocker), unclaimed and not pending, oldest first. */
  ready: SpawnableTask[];
  /** `146`: every blocker is done, but at least one is not merged yet. Never spawnable until it is. */
  waitingOnMerge: Array<{ filename: string; unmergedBlockers: string[]; openPullRequests: OpenPullRequest[] }>;
  /** `192`: the epic's tasks that have a landing result, finished ones included. */
  landings: Array<{ filename: string; landing: LandingRecord }>;
  /** `281`: this epic's task folders whose `.git` points to a missing admin directory (work stranded). */
  brokenWorktrees: BrokenRegistration[];
  /** `cap` minus running and pending, never below 0: how many of `ready` may be spawned now. */
  slots: number;
  /**
   * `355`: the launcher's read-only image check (`maestro-worker-runtime.cjs image --check`), set by the CLI
   * only when a [spawn] line launches a Docker worker. `lines` print before the launch lines; none when current.
   */
  imageCheck?: ReadyImageCheck;
}

/** `355`: what the launcher's image check answered, as `ready` prints it. */
export interface ReadyImageCheck {
  state: "current" | "stale" | "unknown";
  lines: string[];
}

/**
 * `355`: whether `ready` asks the launcher's image check: at least one [spawn] line, and it launches a Docker
 * worker (`worker_runtime` docker). A host runtime or no free slot leaves `ready` as it was.
 */
export function readyNeedsImageCheck(view: EpicReadyView): boolean {
  return view.ready.slice(0, view.slots).some((t) => t.command.startsWith(`node ${WORKER_RUNTIME_SCRIPT} run `));
}

/**
 * The session name a spawned worker gets: `<slug>-<NNN>` from the task's number, else
 * `<slug>-<basename>`. A name given with `claude -n` is kept by the session-name hook (`113`).
 */
export function workerNameFor(slug: string, filename: string): string {
  const base = path.basename(filename).replace(/\.md$/, "");
  const num = /^(\d+)-/.exec(base);
  // `235`: a task scope's worker is `task-<NNN>`, never `task:<NNN>-<NNN>` (a colon in a session name).
  const prefix = isTaskScope(slug) ? "task" : slug;
  return `${prefix}-${num ? num[1] : base}`;
}

/**
 * `235`: which tracker tasks belong to a scope. An epic's are the tasks whose tracker `epic` is its slug; a
 * task scope's is its one recorded task, and only while that task is in no epic.
 */
function scopeMember(
  state: EpicState,
  slug: string,
  tracker: Record<string, TrackerEntry>
): (filename: string) => boolean {
  if (!isTaskScope(slug)) return (f) => tracker[f]?.epic === slug;
  return (f) => f === state.task && !tracker[f]?.epic;
}

/**
 * `claude -n <name> [--model <model>] '/maestro .claude/maestro-tasks/<task.md>'`, quoted for a
 * POSIX shell and run from the task's worktree (`204`). `model` is the project's `worker_model`; omitted or blank leaves the command as it
 * was before the setting existed. With `runtime` "docker" (`175`, the project's `worker_runtime`)
 * it is the containerized launcher's command instead; "host" is byte-identical to before.
 */
export function launchCommandFor(
  name: string,
  filename: string,
  model?: string,
  runtime: WorkerRuntime = "host"
): string {
  if (runtime === "docker") return dockerLaunchCommandFor(name, filename, model);
  const rel = path.posix.join(".claude", "maestro-tasks", path.basename(filename));
  const flag = model?.trim() ? ` --model ${shellQuoteAlways(model.trim())}` : "";
  return `claude -n ${shellQuoteAlways(name)}${flag} ${shellQuoteAlways(`/maestro ${rel}`)}`;
}

/**
 * `204`: the command that makes a host worker's task worktree and writes its commit grant. `289`: with the
 * project's main checkout, the sandbox-excluded command from the installed plugin, pinned to that checkout
 * (`! `-prefixed when the user must run it on the host); never the project's own writable copy unprefixed.
 */
export function prepareCommandFor(filename: string, root?: string): string {
  return prepareStepFor(filename, root).text;
}

/** `319`: `prepareCommandFor` plus why it is not the protected installed copy (null when it is, or without `root`). */
export function prepareStepFor(filename: string, root?: string): { text: string; why: string | null } {
  const task = shellQuoteAlways(path.basename(filename));
  if (root !== undefined) return protectedCommandWithWhy(root, "worker-worktree", task);
  return { text: `node .claude/scripts/maestro-task-status.cjs worker-worktree ${task}`, why: null };
}

/**
 * The manager's spawn list (`125`): the epic's tasks that are ready and that no session has
 * claimed. Ready means the tracker says `ready` AND every blocker the tracker knows is done AND
 * merged (`146`: a done blocker marked `unmerged` puts the task in `waitingOnMerge` instead), so a
 * stale `ready` never spawns a blocked task. A task recorded on a worker but not claimed yet is
 * `pending`, not ready: the worker was spawned and has not started, or its claim aged out while it
 * waits on the user. Listing it as ready would spawn a second worker for it. Done tasks are never
 * listed anywhere.
 */
export function readyTasks(
  projectRoot: string,
  slug: string,
  capArg: number | undefined = undefined,
  home: string = os.homedir(),
  git?: GitRunner
): EpicReadyView {
  const state = readEpicState(projectRoot, slug);
  if (!state) throw new Error(`no epic "${slug}"`);
  const root = mainCheckoutRoot(projectRoot);
  const config = readConfig(root);
  // `251`: an explicit cap wins; without one the project's `max_parallel_workers` (default 5) is the cap.
  // `235`: a task scope has one task, so its cap is always 1.
  const cap = isTaskScope(slug) ? 1 : (capArg ?? resolveMaxParallelWorkers(config));
  if (!Number.isInteger(cap) || cap < 1) throw new Error(`the cap must be a whole number of at least 1, not "${cap}"`);
  const tracker = freshTracker(root);
  const claims = readClaims(root, tasksDirFor(root));
  const model = resolveWorkerModel(config);
  const runtime = resolveWorkerRuntime(config);
  const workerOf = new Map<string, EpicWorker>();
  for (const w of state.workers) if (w.task && !w.finished_at) workerOf.set(path.basename(w.task), w);
  const member = scopeMember(state, slug, tracker);

  const view: EpicReadyView = {
    slug: state.slug,
    cwd: root,
    cap,
    running: [],
    pending: [],
    ready: [],
    waitingOnMerge: [],
    landings: Object.keys(tracker)
      .sort((a, b) => a.localeCompare(b))
      .flatMap((filename) => {
        const { landing } = tracker[filename];
        return member(filename) && landing ? [{ filename, landing }] : [];
      }),
    brokenWorktrees: brokenRegistrations(root).filter((b) =>
      Object.keys(tracker).some((f) => member(f) && `task-${/^(\d+)-/.exec(f)?.[1]}` === b.branch)
    ),
    slots: 0,
  };
  const own = Object.keys(tracker)
    .filter((f) => member(f) && tracker[f].status !== "done")
    .sort((a, b) => a.localeCompare(b));
  for (const filename of own) {
    const claim = claims.get(filename);
    if (claim?.live) {
      view.running.push({ filename, sessionName: claim.sessionName ?? null });
      continue;
    }
    const worker = workerOf.get(filename);
    if (worker) {
      // `188`: a containerized worker whose session stopped and whose conversation was kept resumes
      // instead of starting over.
      const resume = resumeCommandFor(root, worker.name, filename, model, worker.runtime ?? runtime, home);
      view.pending.push({ filename, worker: worker.name, ...(resume ? { resume } : {}) });
      continue;
    }
    const entry = tracker[filename];
    // `146`: inside an epic a done blocker whose work is not merged yet still blocks: the dependent
    // would start from a base without its code.
    const unmerged = entry.blockedBy.filter(
      (b) => tracker[b]?.status === "done" && (tracker[b].unmerged || tracker[b].landing?.result === "pr-opened")
    );
    const unblocked = entry.blockedBy.every((b) => !tracker[b] || tracker[b].status === "done");
    if (unblocked && unmerged.length) {
      view.waitingOnMerge.push({
        filename,
        unmergedBlockers: unmerged,
        openPullRequests: openPullRequestsOf(tracker, filename),
      });
      continue;
    }
    if (entry.status !== "ready" || !unblocked) continue;
    const name = workerNameFor(slug, filename);
    const hostWorktree = runtime === "host" ? worktreePathFor(root, filename) : null;
    const relativePath = path.posix.join(".claude", "maestro-tasks", filename);
    const prepare = hostWorktree ? prepareStepFor(filename, root) : null;
    view.ready.push({
      filename,
      relativePath,
      worker: name,
      command: launchCommandFor(name, filename, model, runtime),
      launchFrom: hostWorktree ?? root,
      ...(prepare ? { prepare: prepare.text } : {}),
      ...(prepare?.why ? { prepareWhy: prepare.why } : {}),
      ...(hostWorktree && git && isIgnoredFile(git, root, relativePath) ? { copiesIgnoredTask: true as const } : {}),
    });
  }
  view.slots = Math.max(0, cap - view.running.length - view.pending.length);
  return view;
}

/**
 * `403`: what the text output of `show` and `ready` needs to fold settled tasks into one count line, kept out
 * of their views so `--json` stays as it was. Without it (`formatEpic(view)`, `formatReady(view)`) every row
 * prints, as with `--all`.
 */
export interface FoldFacts {
  /** Done tasks whose tracker entry says `unmerged: true`. */
  unmerged: ReadonlySet<string>;
  /** Tasks a live session has claimed, done ones included. */
  running: ReadonlySet<string>;
  /** Tasks with an unfinished worker recorded in the scope. */
  activeWorker: ReadonlySet<string>;
}

/** `403`: the fold facts of a scope's tasks, read fresh from the tracker, the claims and the scope's workers. */
export function foldFactsFor(projectRoot: string, slug: string): FoldFacts {
  const state = readEpicState(projectRoot, slug);
  if (!state) throw new Error(`no epic "${slug}"`);
  const root = mainCheckoutRoot(projectRoot);
  const tracker = freshTracker(root);
  const claims = readClaims(root, tasksDirFor(root));
  const member = scopeMember(state, slug, tracker);
  const tasks = Object.keys(tracker).filter(member);
  return {
    unmerged: new Set(tasks.filter((f) => tracker[f].status === "done" && tracker[f].unmerged)),
    running: new Set(tasks.filter((f) => claims.get(f)?.live)),
    activeWorker: new Set(
      state.workers.flatMap((w) => (w.task && !w.finished_at ? [path.basename(w.task)] : [])).filter(member)
    ),
  };
}

/**
 * `403`: how the text output folds one task. `merged`: settled (done, landed `merged`, not flagged unmerged, no
 * live session, no active worker). `no-landing`: done with no landing record and nothing else keeping its row,
 * counted on its own line so it is never taken for merged. `null`: the task keeps its full row.
 */
function foldKindOf(
  filename: string,
  status: string,
  landing: LandingRecord | null,
  facts: FoldFacts,
  live = false,
  worker = false
): "merged" | "no-landing" | null {
  if (status !== "done" || live || worker) return null;
  if (facts.unmerged.has(filename) || facts.running.has(filename) || facts.activeWorker.has(filename)) return null;
  if (!landing) return "no-landing";
  return landing.result === "merged" ? "merged" : null;
}

const foldedLine = (count: number, what: string) => `${count} ${what} not listed (run with --all to list them)`;

/**
 * `222`: an ignored-mode host task has exactly one launch path. A worker started from the main checkout
 * gets no task worktree holding its task file and no commit grant, so the line says so.
 */
export const IGNORED_LAUNCH_NOTE =
  " (the only launch path in this ignored-mode project: from this worktree, after step 1 printed `is ready` with no `NOT ready` or `NOT copied`; never from the main checkout, where the worker has no task worktree with its task file and no commit grant)";

/**
 * Plain-text rendering of `readyTasks`: what to spawn now, what waits for a free slot. `403`: with `fold`, the
 * landing results of settled tasks are one count line naming `--all`; `pr-opened` and `refused` always print.
 * A task scope's own result always prints.
 */
export function formatReady(view: EpicReadyView, fold?: FoldFacts): string {
  const lines = [
    `${isTaskScope(view.slug) ? "Task scope" : "Epic"} ${view.slug}: ${view.ready.length} ready, unclaimed task(s); ${view.running.length} running, ` +
      `${view.pending.length} spawned but not claimed yet; cap ${view.cap}, ${view.slots} slot(s) free`,
    `  main checkout: ${view.cwd}`,
    ...(view.imageCheck?.lines ?? []).map((l) => `  ${l}`),
  ];
  view.ready.forEach((t, i) => {
    const tag = i < view.slots ? "spawn" : "waits for a slot";
    lines.push(`  ${t.filename}  worker "${t.worker}"  [${tag}]`);
    if (t.prepare)
      lines.push(
        `    1. prepare (run first, from ${view.cwd}; if it prints a \`!\` command the user runs it, then run this again before launching${t.copiesIgnoredTask ? "; git ignores this task file, so this step copies it into the worktree" : ""}): ${t.prepare}`,
        ...(t.prepareWhy ? [`       (not the protected installed copy: ${t.prepareWhy})`] : []),
        `    2. launch from ${t.launchFrom}${t.copiesIgnoredTask ? IGNORED_LAUNCH_NOTE : ""}: ${t.command}`
      );
    else lines.push(`    launch from ${t.launchFrom}: ${t.command}`);
  });
  for (const r of view.running)
    lines.push(`  ${r.filename}  running in session ${r.sessionName ? `"${r.sessionName}"` : "(unnamed)"}`);
  for (const p of view.pending) {
    lines.push(`  ${p.filename}  spawned as "${p.worker}", not claimed yet`);
    if (p.resume)
      lines.push(
        `    if its session stopped, resume it with its conversation (never a fresh spawn; this fails if its session is still running):`,
        `    ${p.resume}`
      );
  }
  for (const b of view.brokenWorktrees) lines.push(formatBrokenRegistration(view.cwd, b));
  for (const w of view.waitingOnMerge) {
    const open = new Set(w.openPullRequests.map((p) => p.blocker));
    const byHand = w.unmergedBlockers.filter((b) => !open.has(b));
    const why = openPullRequestWords(w.openPullRequests);
    if (byHand.length)
      why.push(`waiting on merge: ${byHand.join(", ")} done but not merged (run merge or mark-merged)`);
    lines.push(`  ${w.filename}  ${why.join("; ")}`);
  }
  const facts = isTaskScope(view.slug) ? undefined : fold;
  // `landings` holds only tasks with a record, so a done one folds only as `merged`.
  const shown = facts
    ? view.landings.filter((l) => foldKindOf(l.filename, "done", l.landing, facts) !== "merged")
    : view.landings;
  const folded = view.landings.length - shown.length;
  if (view.landings.length) lines.push("  landing results:");
  for (const l of shown) lines.push(`    ${l.filename}  ${formatLandingRecord(l.landing)}`);
  if (folded) lines.push(`    ${foldedLine(folded, "merged result(s)")}`);
  return lines.join("\n");
}

/** One unacknowledged inbox line, as `formatEpic` and the CLI's `reports` print it. */
export function formatInboxEntry(
  entry: EpicInboxEntry & { path: string; redirects?: number; handle?: string }
): string {
  if (entry.kind === "review") {
    const redirects = entry.redirects ?? 0;
    const capNote = redirects >= MANAGER_REDIRECT_CAP ? ", a redirect now escalates to human review" : "";
    return (
      `${entry.id}  manager review round ${entry.round} for ${entry.task}${entry.from ? ` (${entry.from})` : ""}` +
      `  redirects ${redirects}/${MANAGER_REDIRECT_CAP}${capNote}  ${entry.path}`
    );
  }
  const handle = entry.handle ?? entry.id;
  if (entry.kind === "question")
    return `${handle}  worker question for ${entry.task}${entry.from ? ` (${entry.from})` : ""}  ${entry.path}`;
  if (entry.kind === "launch-failed")
    return `${handle}  launch failed for ${entry.task}${entry.worker ? ` (worker "${entry.worker}")` : ""}: ${entry.reason}  ${entry.path}`;
  if (entry.kind === "note")
    return `${handle}  from epic ${entry.from_epic}${entry.from ? ` (${entry.from})` : ""}${entry.needs_reply ? "  NEEDS REPLY" : ""}  ${entry.path}`;
  return `${handle}  ${entry.task}  ${entry.path}`;
}

/** `338`: the largest inbox file `reports` prints inline; a longer one is read from its path. */
export const INBOX_BODY_MAX_CHARS = 1500;
export const INBOX_BODY_MAX_LINES = 30;

/**
 * `338`: an inbox line as the CLI's `reports` prints it: `formatInboxEntry`'s line, then the entry's file
 * read now, indented under it when it is short (at most `INBOX_BODY_MAX_LINES` lines and
 * `INBOX_BODY_MAX_CHARS` characters), so the manager decides without a separate Read. A longer or
 * unreadable file prints one line saying to read the path. The body is the file's text, never the event's.
 */
export function formatInboxEntryWithBody(
  entry: EpicInboxEntry & { path: string; redirects?: number; handle?: string; workerRuntime?: "docker" }
): string {
  // `374`: a Docker worker's entry ends with the line naming the reference to read before handling it.
  const runtime = entry.workerRuntime === "docker" ? `\n    ${DOCKER_RUNTIME_LINE}` : "";
  return inboxEntryBody(entry) + runtime;
}

/** The entry's header and its file's body, or a count when the file is over a cap. */
function inboxEntryBody(entry: EpicInboxEntry & { path: string; redirects?: number; handle?: string }): string {
  const head = formatInboxEntry(entry);
  let body: string;
  try {
    body = fs.readFileSync(entry.path, "utf8").trim();
  } catch {
    return `${head}\n    (file unreadable: read ${entry.path})`;
  }
  const lines = body.split("\n");
  // `342`: the hint names the cap that was hit, so a short file of long lines does not read as "few lines".
  if (lines.length > INBOX_BODY_MAX_LINES)
    return `${head}\n    (${lines.length} lines, over the ${INBOX_BODY_MAX_LINES}-line cap: read the file)`;
  if (body.length > INBOX_BODY_MAX_CHARS)
    return `${head}\n    (${body.length} characters, over the ${INBOX_BODY_MAX_CHARS}-character cap: read the file)`;
  return [head, "    --- file content ---", ...lines.map((l) => `    ${l}`.trimEnd()), "    --- end ---"].join("\n");
}

function formatCrossEpicEdge(edge: CrossEpicEdge): string {
  const other = edge.otherEpic ? `epic ${edge.otherEpic}` : "no epic";
  return edge.direction === "blocked-by-other"
    ? `${edge.task}  blocked by ${edge.blockedBy} (${other})`
    : `${edge.blockedBy}  blocks ${edge.task} (${other})`;
}

/**
 * Plain-text rendering of `showEpic` for a person or a model reading CLI output. `403`: with `fold`, settled tasks
 * are one count line naming `--all`, done tasks with no landing record another, and the finished workers a
 * count. A task scope's one task always prints its row.
 */
export function formatEpic(view: EpicView, fold?: FoldFacts): string {
  const lines = [
    isTaskScope(view.slug) ? `Task scope ${view.slug}` : `Epic ${view.slug}`,
    ...(view.goalFile ? [`  goal file: ${view.goalFile}`] : []),
    `  manager:   ${view.manager ?? "(none recorded)"}`,
    ...(view.managerSessionId ? [`  manager session: ${view.managerSessionId}`] : []),
    `  workers:   ${view.workers.length ? view.workers.map((w) => (w.pane ? `${w.name} (pane ${w.pane})` : w.name)).join(", ") : "(none recorded)"}`,
    ...(!view.finishedWorkers.length
      ? []
      : fold
        ? [
            `  finished:  ${view.finishedWorkers.length} worker(s) (session stopped; run with --all to list their names)`,
          ]
        : [`  finished:  ${view.finishedWorkers.map((w) => w.name).join(", ")} (session stopped)`]),
    `  tasks (${view.tasks.length}):`,
  ];
  const facts = isTaskScope(view.slug) ? undefined : fold;
  const folded = { merged: 0, "no-landing": 0 };
  for (const t of view.tasks) {
    const kind = facts ? foldKindOf(t.filename, t.status, t.landing, facts, !!t.running, !!t.workerRuntime) : null;
    if (kind) {
      folded[kind] += 1;
      continue;
    }
    const who = t.running
      ? ` — running in session ${t.running.sessionName ? `"${t.running.sessionName}"` : "(unnamed)"}`
      : "";
    lines.push(`    ${t.filename}  [${t.status}]${who}`);
    if (t.nameMismatch)
      lines.push(
        `      name mismatch: the recorded worker is "${t.nameMismatch.recorded}" but the claim's session is "${t.nameMismatch.claim}"; its reports arrive under the claim's name, so a message addressed by the recorded name may miss it`
      );
    if (t.workerRuntime === "docker") lines.push(`      ${DOCKER_RUNTIME_LINE}`);
    else if (t.workerRuntime === "host") lines.push("      worker runtime: host (recorded at launch)");
    else if (t.workerRuntime)
      lines.push("      worker runtime: not recorded (launched before 181): ask the user which runtime it ran in");
    if (t.resume) lines.push(`      if its worker's session stopped, resume it with its conversation: ${t.resume}`);
    if (t.landing) lines.push(`      landing: ${formatLandingRecord(t.landing)}`);
    for (const why of openPullRequestWords(t.openPullRequests)) lines.push(`      ${why}`);
  }
  if (folded.merged) lines.push(`    ${foldedLine(folded.merged, "done and merged task(s)")}`);
  if (folded["no-landing"])
    lines.push(
      `    ${foldedLine(folded["no-landing"], "done task(s) with no landing record (none recorded as merged)")}`
    );
  lines.push(`  unacknowledged reports, notes and review requests (${view.unacknowledged.length}):`);
  for (const r of view.unacknowledged) lines.push(`    ${formatInboxEntry(r)}`);
  lines.push(`  cross-epic dependencies (${view.crossEpic.length}):`);
  for (const e of view.crossEpic) lines.push(`    ${formatCrossEpicEdge(e)}`);
  return lines.join("\n");
}

/**
 * `245`: how to open an epic's manager when no session of it is running.
 * `resume` when its session id is recorded (`claude --resume <id>`), else `fresh`: a new
 * `/maestro-manager <slug>` session, named with the recorded manager name when there is one. Both run
 * from the MAIN checkout. Throws when the epic does not exist or its manager is live (never a second
 * session of the same manager). The caller starts it (a herdr tab, else the command printed).
 */
export interface OpenManagerPlan {
  slug: string;
  mode: "resume" | "fresh";
  manager: string | null;
  sessionId: string | null;
  command: string;
  launchFrom: string;
  /** The herdr tab label. */
  label: string;
  /**
   * `249`: `on` when `manager_channels` is on and the flag is in `command`; `unknown-marketplace` when it is on
   * but the install names no single marketplace (the command is then the unchanged one); `off` otherwise.
   */
  channels: "on" | "off" | "unknown-marketplace";
  /** `249`: the recorded blocked-channels report, when a manager wrote one. */
  channelsBlocked: ChannelsBlockedReport | null;
}

export function openManagerPlan(
  projectRoot: string,
  slug: string,
  at: number = Date.now(),
  home: string = os.homedir()
): OpenManagerPlan {
  const state = readEpicState(projectRoot, slug);
  if (!state) throw new Error(`no epic "${slug}"`);
  const manager = state.manager?.name ?? null;
  const sessionId = validSessionId(state.manager?.session_id) ? state.manager.session_id : null;
  if (manager && isManagerSessionLive(projectRoot, manager, at))
    throw new Error(
      `the manager of "${slug}" ("${manager}") is live: message it instead of opening a second session of it`
    );
  const main = mainCheckoutRoot(projectRoot);
  const wantsChannels = resolveManagerChannels(readConfig(main));
  const marketplace = wantsChannels ? installedMaestroMarketplace(main, home) : null;
  const channels = !wantsChannels ? "off" : marketplace ? "on" : "unknown-marketplace";
  // `249`: the flag takes a list, so it goes LAST; off (or no marketplace) leaves the command without it.
  const flag = marketplace ? ` ${channelFlagFor(marketplace)}` : "";
  // `446`: every manager compacts at MANAGER_AUTOCOMPACT, channels on or off.
  const command =
    (sessionId
      ? `claude --resume ${shellQuoteAlways(sessionId)} ${MANAGER_AUTOCOMPACT_FLAG}`
      : `claude${manager ? ` -n ${shellQuoteAlways(manager)}` : ""} ${MANAGER_AUTOCOMPACT_FLAG} ${shellQuoteAlways(`/maestro-manager ${slug}`)}`) +
    flag;
  return {
    slug,
    mode: sessionId ? "resume" : "fresh",
    manager,
    sessionId,
    command,
    launchFrom: mainCheckoutRoot(projectRoot),
    label: manager ?? `manager-${slug}`,
    channels,
    channelsBlocked: wantsChannels ? readChannelsBlocked(main) : null,
  };
}

/** `249`: the lines about the channel flag in a plan: nothing while the setting is off. */
function channelWords(plan: OpenManagerPlan): string {
  if (plan.channels === "off") return "";
  if (plan.channels === "unknown-marketplace")
    return "  Channels: manager_channels is on, but the maestro plugin is not installed from one marketplace here, so the command has no channel flag. Tell the user to install the plugin with /plugin.\n";
  return (
    "  Channels: manager_channels is on, so the command carries the doorbell flag. Claude Code asks the user to confirm it at every start and that cannot be skipped: tell the user the opened manager waits at that dialog until they confirm it.\n" +
    (plan.channelsBlocked
      ? `  Channels: a manager already reported the channel blocked by org policy (${plan.channelsBlocked.reportedAt}); the doorbell will not wake it, so keep the inbox watcher armed.\n`
      : "")
  );
}

/** `245`: the plan as the lines the CLI prints. */
export function formatOpenManagerPlan(plan: OpenManagerPlan): string {
  return (
    `Maestro epic: the manager of "${plan.slug}" is not live; open it ${
      plan.mode === "resume"
        ? `by resuming its recorded session ${plan.sessionId}`
        : "as a fresh session (no session id is recorded)"
    }.\n` +
    `  1. launch from: ${plan.launchFrom}\n  2. tab label:   ${plan.label}\n  3. command:     ${plan.command}\n` +
    '  In herdr: herdr tab create --workspace "$HERDR_WORKSPACE_ID" --cwd <launch from> --label <tab label> --no-focus, then herdr pane run <pane id> "<command>". ' +
    "Without herdr, print the command for the user to run from that directory. The opened manager handles everything waiting in its inbox.\n" +
    channelWords(plan)
  );
}

/**
 * `245`: what the sender of a `--needs-reply` note does when the receiving manager is not live:
 * `never` (the note waits), `open` (mode auto, or the epic is in the always-list) or `ask` the user.
 */
export function openPolicyFor(projectRoot: string, slug: string): OpenPolicy {
  return resolveOpenClosedManagerPolicy(readConfig(mainCheckoutRoot(projectRoot)), slug);
}

// `252`: the epic's post-mortem items. A worker records its own before its done report (its session
// log is deleted when the session ends) and the manager records the ones a worker cannot see; the
// user later decides them in the manager session. One file per epic, written only through these
// functions: read-modify-write under the epic's lock, by rename, with task 191's stale-view refusal. Kept out of state.json: a containerized worker's stale view of
// that file refuses writes, and a post-mortem must never wait on it.

export const POST_MORTEM_FILE = "post-mortem.json";
/** `371`: decided items move here at the epic end boundary, beside `post-mortem.json`, same shape. */
export const POST_MORTEM_ARCHIVE_FILE = "post-mortem-archive.json";
export const POST_MORTEM_DECISIONS = ["fix", "explore", "task", "drop"] as const;
export type PostMortemDecision = (typeof POST_MORTEM_DECISIONS)[number];
export type PostMortemStatus = "unreviewed" | PostMortemDecision;
export const POST_MORTEM_PRIORITIES = ["high", "normal", "low"] as const;
export type PostMortemPriority = (typeof POST_MORTEM_PRIORITIES)[number];

export interface PostMortemSource {
  kind: "worker" | "manager";
  /** The task a worker's item is about. */
  task?: string;
  /** The recording session's name. */
  session?: string;
}

export interface PostMortemItem {
  id: string;
  source: PostMortemSource;
  /** When it was recorded (ISO). */
  at: string;
  description: string;
  evidence: string;
  /** Short label that groups items that come back across tasks; absent = grouped by description. */
  topic?: string;
  priority: PostMortemPriority;
  status: PostMortemStatus;
  decided_at?: string;
  decision_note?: string;
}

export function isPostMortemDecision(value: unknown): value is PostMortemDecision {
  return typeof value === "string" && (POST_MORTEM_DECISIONS as readonly string[]).includes(value);
}

export function isPostMortemPriority(value: unknown): value is PostMortemPriority {
  return typeof value === "string" && (POST_MORTEM_PRIORITIES as readonly string[]).includes(value);
}

function postMortemPath(dir: string, name: string = POST_MORTEM_FILE): string {
  return path.join(dir, name);
}

/** `371`: the live items (`post-mortem.json`) or the archived ones (`post-mortem-archive.json`). */
function readPostMortemItems(dir: string, name: string = POST_MORTEM_FILE): PostMortemItem[] {
  const file = postMortemPath(dir, name);
  const what = name === POST_MORTEM_FILE ? "the epic's post-mortem items" : "the epic's archived post-mortem items";
  // `252`: a container whose view of the file is behind the host's must not read it to write it back, so no
  // recorded item is overwritten. `391`: it reads the copy the file's stamp carries instead (every writer holds
  // the epic's lock); with no valid copy it still refuses, as for the epic's state.json (`191`).
  const text = readCurrentShared(file, what, isContainerWorker());
  if (text === null) return []; // no item recorded yet
  // A file that exists but does not parse is never read as empty: the next write would erase it.
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(`${what} (${file}) are unreadable; nothing was written`);
  }
  const items = data && typeof data === "object" ? (data as { items?: unknown }).items : null;
  if (!Array.isArray(items)) throw new Error(`${what} (${file}) are unreadable; nothing was written`);
  return items as PostMortemItem[];
}

function writePostMortemItems(dir: string, items: PostMortemItem[], name: string = POST_MORTEM_FILE): void {
  // stamped and written by rename, like state.json: a reader never sees half a file
  writeStamped(postMortemPath(dir, name), `${JSON.stringify({ items }, null, 2)}\n`);
}

/** The number of a `pNNN` id, 0 for anything else. */
function postMortemNumber(id: string): number {
  return Number(/^p(\d+)$/.exec(id)?.[1] ?? 0);
}

export interface PostMortemInput {
  description: string;
  evidence: string;
  topic?: string;
  priority?: PostMortemPriority;
  /** The worker's task, or absent for the manager's own item. */
  task?: string;
  session?: string;
}

function postMortemDir(projectRoot: string, slug: string): string {
  const dir = epicDirFor(projectRoot, slug);
  if (!dir || !fs.existsSync(path.join(dir, STATE_FILE))) throw new Error(`no epic "${slug}"`);
  return dir;
}

/**
 * Record one unreviewed item. A worker passes `task` (its epic is the task's, see
 * `epicOfTask`); the manager passes none. Never applies a fix and asks nobody.
 */
export function recordPostMortemItem(projectRoot: string, slug: string, input: PostMortemInput): PostMortemItem {
  const description = (input.description ?? "").trim();
  const evidence = (input.evidence ?? "").trim();
  if (!description) throw new Error("a post-mortem item needs a description");
  if (!evidence) throw new Error("a post-mortem item needs its evidence (a log line, a command, a file)");
  if (input.priority !== undefined && !isPostMortemPriority(input.priority))
    throw new Error(`priority must be one of ${POST_MORTEM_PRIORITIES.join(", ")}`);
  const dir = postMortemDir(projectRoot, slug);
  const topic = input.topic?.trim();
  const session = input.session?.trim();
  const source: PostMortemSource = input.task
    ? { kind: "worker", task: path.basename(input.task), ...(session ? { session } : {}) }
    : { kind: "manager", ...(session ? { session } : {}) };
  return withLock(dir, () => {
    const items = readPostMortemItems(dir);
    // `371`: ids keep counting across the archive, so a new item never reuses an archived id
    const archived = readPostMortemItems(dir, POST_MORTEM_ARCHIVE_FILE);
    const max = [...items, ...archived].reduce((m, i) => Math.max(m, postMortemNumber(i.id)), 0);
    const item: PostMortemItem = {
      id: `p${String(max + 1).padStart(3, "0")}`,
      source,
      at: now(),
      description,
      evidence,
      ...(topic ? { topic } : {}),
      priority: input.priority ?? "normal",
      status: "unreviewed",
    };
    items.push(item);
    writePostMortemItems(dir, items);
    return item;
  });
}

/** The worker's entry point: the item goes to the epic the task belongs to; null when it belongs to none. */
export function recordPostMortemForTask(
  projectRoot: string,
  task: string,
  input: Omit<PostMortemInput, "task">
): { epic: string; item: PostMortemItem } | null {
  const slug = epicOfTask(projectRoot, path.basename(task));
  if (!slug) return null;
  return { epic: slug, item: recordPostMortemItem(projectRoot, slug, { ...input, task }) };
}

export interface PostMortemGroup {
  key: string;
  label: string;
  count: number;
  priority: PostMortemPriority;
  /** Distinct tasks the items come from, plus "manager" for the manager's own. */
  sources: string[];
  items: PostMortemItem[];
}

function groupKey(i: PostMortemItem): string {
  return (i.topic ?? i.description)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

const PRIORITY_RANK: Record<PostMortemPriority, number> = { high: 0, normal: 1, low: 2 };

/** Only the unreviewed items, repeated ones grouped and counted, highest priority first, then most repeated, then oldest. */
export function reviewPostMortem(projectRoot: string, slug: string): PostMortemGroup[] {
  const dir = postMortemDir(projectRoot, slug);
  const byKey = new Map<string, PostMortemItem[]>();
  for (const i of readPostMortemItems(dir)) {
    if (i.status !== "unreviewed") continue;
    const key = groupKey(i);
    byKey.set(key, [...(byKey.get(key) ?? []), i]);
  }
  const groups: PostMortemGroup[] = [...byKey.entries()].map(([key, items]) => ({
    key,
    label: items[0].topic ?? items[0].description,
    count: items.length,
    priority: items.reduce<PostMortemPriority>(
      (p, i) => (PRIORITY_RANK[i.priority] < PRIORITY_RANK[p] ? i.priority : p),
      "low"
    ),
    sources: [...new Set(items.map((i) => i.source.task ?? "manager"))],
    items,
  }));
  return groups.sort(
    (a, b) =>
      PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] ||
      b.count - a.count ||
      a.items[0].at.localeCompare(b.items[0].at)
  );
}

/** `371`: how much of a description one review line keeps. */
export const POST_MORTEM_LINE_CHARS = 100;

/** One line, at most `max` characters: whitespace folded, an ellipsis where it was cut. */
function shortText(text: string, max: number = POST_MORTEM_LINE_CHARS): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length <= max ? flat : `${flat.slice(0, max - 3).trimEnd()}...`;
}

/** A group's sources, short: a task file by its number, the manager as "manager". */
function shortSource(source: string): string {
  return /^(\d+)-/.exec(source)?.[1] ?? source;
}

/**
 * `371`: one short line per unreviewed item (id, priority, topic, the first
 * `POST_MORTEM_LINE_CHARS` of the description), never the evidence. A repeated group gets one header
 * line with its count and sources, and its items' lines under it carry no topic (the header has it).
 * The full item is `post-mortem-show`.
 */
export function formatPostMortemReview(slug: string, groups: PostMortemGroup[]): string {
  if (!groups.length) return `Maestro epic: no unreviewed post-mortem items for "${slug}"\n`;
  const total = groups.reduce((n, g) => n + g.count, 0);
  const lines = [
    `Maestro epic: ${total} unreviewed post-mortem item(s) in ${groups.length} group(s) for "${slug}", highest priority first`,
  ];
  for (const g of groups) {
    if (g.count === 1) {
      const [i] = g.items;
      lines.push(`${i.id} [${i.priority}] ${i.topic ? `${shortText(i.topic, 40)}: ` : ""}${shortText(i.description)}`);
      continue;
    }
    lines.push(`[${g.priority}] ${shortText(g.label, 60)} (x${g.count}; ${g.sources.map(shortSource).join(", ")})`);
    for (const i of g.items) lines.push(`   ${i.id} [${i.priority}] ${shortText(i.description)}`);
  }
  lines.push(
    `Full item: post-mortem-show ${slug} <id>...  Decide: post-mortem-decide ${slug} <fix|explore|task|drop> <id>...`
  );
  return `${lines.join("\n")}\n`;
}

export interface PostMortemShown {
  item: PostMortemItem;
  /** True when the item was found in `post-mortem-archive.json`. */
  archived: boolean;
}

/**
 * `371`: the full items named, from `post-mortem.json` first, then the archive. All or nothing: an
 * id in neither file throws.
 */
export function showPostMortem(projectRoot: string, slug: string, ids: string[]): PostMortemShown[] {
  if (!ids.length) throw new Error("name at least one item id");
  const dir = postMortemDir(projectRoot, slug);
  const items = readPostMortemItems(dir);
  const archived = readPostMortemItems(dir, POST_MORTEM_ARCHIVE_FILE);
  return ids.map((id) => {
    const live = items.find((i) => i.id === id);
    if (live) return { item: live, archived: false };
    const old = archived.find((i) => i.id === id);
    if (old) return { item: old, archived: true };
    throw new Error(`no post-mortem item "${id}" in epic "${slug}"`);
  });
}

export function formatPostMortemShow(shown: PostMortemShown[]): string {
  const blocks = shown.map(({ item: i, archived }) => {
    const who =
      i.source.kind === "manager"
        ? `manager${i.source.session ? ` / ${i.source.session}` : ""}`
        : `${i.source.task}${i.source.session ? ` / ${i.source.session}` : ""}`;
    const lines = [
      `${i.id} [${i.priority}] ${i.status}${archived ? " (archived)" : ""}, recorded ${i.at} by ${who}`,
      ...(i.topic ? [`  topic: ${i.topic}`] : []),
      `  description: ${i.description}`,
      `  evidence: ${i.evidence}`,
    ];
    if (i.status !== "unreviewed")
      lines.push(
        `  decided: ${i.status}${i.decided_at ? ` at ${i.decided_at}` : ""}${i.decision_note ? `: ${i.decision_note}` : ""}`
      );
    return lines.join("\n");
  });
  return `${blocks.join("\n\n")}\n`;
}

/**
 * Record the user's decision on unreviewed items. All or nothing: an unknown id, or one already
 * decided, throws and nothing is written. A decided item is never listed again.
 */
export function decidePostMortem(
  projectRoot: string,
  slug: string,
  ids: string[],
  decision: PostMortemDecision,
  note?: string
): PostMortemItem[] {
  if (!isPostMortemDecision(decision)) throw new Error(`decision must be one of ${POST_MORTEM_DECISIONS.join(", ")}`);
  if (!ids.length) throw new Error("name at least one item id");
  const dir = postMortemDir(projectRoot, slug);
  return withLock(dir, () => {
    const items = readPostMortemItems(dir);
    let archived: PostMortemItem[] | null = null;
    const picked = ids.map((id) => {
      const item = items.find((i) => i.id === id);
      if (!item) {
        // `371`: an archived item was decided before the end boundary moved it
        archived ??= readPostMortemItems(dir, POST_MORTEM_ARCHIVE_FILE);
        const old = archived.find((i) => i.id === id);
        if (old) throw new Error(`${id} is already decided (${old.status}) and archived`);
        throw new Error(`no post-mortem item "${id}" in epic "${slug}"`);
      }
      if (item.status !== "unreviewed") throw new Error(`${id} is already decided (${item.status})`);
      return item;
    });
    const at = now();
    const text = note?.trim();
    for (const item of picked) {
      item.status = decision;
      item.decided_at = at;
      if (text) item.decision_note = text;
    }
    writePostMortemItems(dir, items);
    return picked;
  });
}

/**
 * `371`: move the decided items from `post-mortem.json` to `post-mortem-archive.json`, keeping the
 * unreviewed ones. Called by the epic end boundary. Under the epic's lock; the archive is written
 * before the live file, and an id already in the archive is not added twice, so a run cut short
 * between the two writes is finished by the next one. Nothing decided writes nothing. Returns how
 * many items moved.
 */
export function archivePostMortem(projectRoot: string, slug: string): number {
  const dir = postMortemDir(projectRoot, slug);
  return withLock(dir, () => {
    const items = readPostMortemItems(dir);
    const decided = items.filter((i) => i.status !== "unreviewed");
    if (!decided.length) return 0;
    const archived = readPostMortemItems(dir, POST_MORTEM_ARCHIVE_FILE);
    const known = new Set(archived.map((i) => i.id));
    writePostMortemItems(dir, [...archived, ...decided.filter((i) => !known.has(i.id))], POST_MORTEM_ARCHIVE_FILE);
    writePostMortemItems(
      dir,
      items.filter((i) => i.status === "unreviewed")
    );
    return decided.length;
  });
}
