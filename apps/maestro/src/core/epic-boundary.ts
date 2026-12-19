// Epic boundaries: decide whether an epic's start or end step is due, claim it atomically, and
// produce its scope. The maestro-manager skill calls this and never works out due-ness, once-only
// state or scope itself.
//
//   <epic dir>/boundary/<phase>-<n>/scope.txt   one path per line, sorted, relative to the git root
//                                               (the project root without git). The manager saves
//                                               each skill's output beside it, so a rerun gets a
//                                               new folder and never overwrites an earlier one.
//
// A run is claimed if and only if its scope file was written: the decision, the git calls, the
// scope write and the record all happen inside one `updateState` callback, so a throw records
// nothing. `epics.ts` keeps its fs/path-only rule, which is why the git calls live here. Git is
// reached directly rather than through `git.ts`, whose port only initialises repositories; every
// call is read-only and a failure means "no git answer", never an error.

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

import { readClaims } from "./claims.js";
import { readConfig } from "./config.js";
import {
  archivePostMortem,
  epicDirFor,
  isTaskScope,
  readEpicState,
  unacknowledgedHandles,
  updateState,
  type EpicState,
} from "./epics.js";
import { resolveSkillLists } from "./skill-lists.js";
import { readTaskTracker, sectionOf, tasksDirFor, type TrackerEntry } from "./tasks.js";
import { mainCheckoutRoot } from "./worktree.js";

export type EpicBoundaryPhase = "start" | "end";

/** `371`: what the end boundary did with the decided post-mortem items. */
export type PostMortemArchiveOutcome = { moved: number } | { error: string; slug: string };

export type EpicBoundaryResult =
  | { outcome: "none"; reason?: string; archive?: PostMortemArchiveOutcome }
  | { outcome: "not-due"; reason: string }
  | { outcome: "already-ran"; at: string; archive?: PostMortemArchiveOutcome }
  | {
      outcome: "run";
      archive?: PostMortemArchiveOutcome;
      skills: string[];
      /** Absolute path of this run's scope file. */
      scopeFile: string;
      /** How many paths the scope file holds. */
      paths: number;
    };

const BOUNDARY_DIR = "boundary";
const SCOPE_FILE = "scope.txt";
/** Below the epic lock's stale age, so a hung git can never get the lock broken under it. */
const GIT_TIMEOUT_MS = 10000;

/** One git output, or null when git failed: no git, not a repository, no commit, a bad revision. */
function git(root: string, args: string[]): string | null {
  try {
    return execFileSync("git", ["-C", root, ...args], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      timeout: GIT_TIMEOUT_MS,
    });
  } catch {
    return null;
  }
}

/**
 * The folder scope paths are relative to, as a real path: the git toplevel, or the project itself
 * when it is not in a repository. Git always answers with a real path, so `root` is resolved too,
 * or a project reached through a symlink would get a prefix full of `..`.
 */
function scopeBase(root: string): { base: string; prefix: string } {
  const real = fs.realpathSync(root);
  const base = git(root, ["rev-parse", "--show-toplevel"])?.trim() || real;
  return { base, prefix: path.relative(base, real).split(path.sep).join("/") };
}

/**
 * Files changed from `base` to HEAD, or null when `base` can't be diffed (unreachable, no git).
 * Paths are relative to the git root, and the `.` pathspec keeps them inside the project even when
 * it is nested in its repository, so a rename across the project's edge counts only on its inside
 * end. `diff.relative` is forced off because a user's setting would otherwise change the paths.
 */
function changedSince(root: string, base: string): string[] | null {
  if (!/^[0-9a-f]{7,64}$/.test(base)) return null;
  const out = git(root, ["-c", "diff.relative=false", "diff", "--name-only", "-z", base, "HEAD", "--", "."]);
  return out === null ? null : out.split("\0").filter(Boolean);
}

/**
 * Bookkeeping a task's landing merge carries that is not the epic's own code.
 *
 * One of three bookkeeping lists, kept apart on purpose (`364`): `landing-guards.ts`'s `BOOKKEEPING_DIRS` /
 * `isBookkeepingPath` and `merge-trust.ts`'s `isBookkeepingMove` answer other questions. This one only
 * drops paths from the files an epic's landings changed (the end boundary's scope), so it is the widest: the
 * whole of `.claude/maestro-tasks/` (task files included) at any depth of the path, no project prefix. A
 * task file is not code the epic wrote, but a merge still leaves it to the user (`landing-guards.ts`), and
 * only a top-level one is a bookkeeping move (`merge-trust.ts`), so neither of those can take this list.
 */
const BOOKKEEPING = /(^|\/)(\.claude\/epics|\.claude\/managed-tasks|\.claude\/maestro-tasks|scribe-output)\//;

/**
 * Files the first-parent diff of one landing commit changed, or null when it can't be diffed (an
 * unknown commit, a root commit, no git). Same pathspec rules as `changedSince`.
 */
function changedByCommit(root: string, sha: string): string[] | null {
  if (!/^[0-9a-f]{7,64}$/.test(sha)) return null;
  const out = git(root, ["-c", "diff.relative=false", "diff", "--name-only", "-z", `${sha}^1`, sha, "--", "."]);
  return out === null ? null : out.split("\0").filter((p) => p && !BOOKKEEPING.test(p));
}

/**
 * One `## Touched surfaces` entry as a normalised relative path, or null for anything that is not
 * a bare path: an annotation or prose (whitespace), a glob, an absolute path, or a `..` segment.
 * Brackets are left to the existence check: `routes/[id].tsx` is a real file name.
 */
function surfacePath(line: string): string | null {
  const entry = line
    .trim()
    .replace(/^[-*+]\s+/, "")
    .replace(/^`([^`]*)`$/, "$1");
  if (!entry || /[\s`*?{}]/.test(entry) || entry.startsWith("~") || path.isAbsolute(entry)) return null;
  if (entry.split("/").includes("..")) return null;
  return path.posix.normalize(entry);
}

/** Every path the epic's tasks name under `## Touched surfaces`. A task without one adds nothing. */
function touchedSurfaces(root: string, tasks: string[]): string[] {
  const dir = tasksDirFor(root);
  return tasks.flatMap((task) => {
    let content: string;
    try {
      content = fs.readFileSync(path.join(dir, task), "utf8");
    } catch {
      return [];
    }
    const section = sectionOf(content, /^##\s+Touched surfaces\s*$/m) ?? "";
    return section
      .split("\n")
      .slice(1)
      .flatMap((line) => surfacePath(line) ?? []);
  });
}

function isFile(file: string): boolean {
  try {
    return fs.statSync(file).isFile();
  } catch {
    return false;
  }
}

/** Sorted, de-duplicated, existing files only: what a scope file holds. */
function scopeEntries(base: string, paths: string[]): string[] {
  return [...new Set(paths)].filter((p) => isFile(path.join(base, p))).sort();
}

/** Why the start moment has passed or has not come yet, or null when it is due. */
function startBlocker(root: string, state: EpicState, tasks: string[], tracker: Record<string, TrackerEntry>) {
  if (!tasks.length) return "the epic has no tasks yet";
  if (state.workers.length) return "the epic already has workers";
  const claims = readClaims(root, tasksDirFor(root));
  const running = tasks.filter((t) => claims.get(t)?.live);
  if (running.length) return `already running: ${running.join(", ")}`;
  const done = tasks.filter((t) => tracker[t].status === "done");
  return done.length ? `already done: ${done.join(", ")}` : null;
}

/**
 * Why the epic is not finished, or null when it is. Review requests do not hold it back.
 * `173`: an unacknowledged report or note FILE in the inbox counts even when the log no longer lists
 * it (a git operation put back an older `state.json`), and each is named by its handle, so two
 * entries sharing an id are both named, each the way `ack` takes it.
 */
function endBlocker(state: EpicState, epicDir: string, tasks: string[], tracker: Record<string, TrackerEntry>) {
  if (!tasks.length) return "the epic has no tasks";
  const open = tasks.filter((t) => tracker[t].status !== "done");
  if (open.length) return `not done: ${open.join(", ")}`;
  const unmerged = tasks.filter((t) => tracker[t].unmerged);
  if (unmerged.length) return `not merged: ${unmerged.join(", ")}`;
  const waiting = unacknowledgedHandles(state, epicDir);
  return waiting.length ? `not acknowledged: ${waiting.join(", ")}` : null;
}

/** The epic's tasks, sorted. */
function epicTasks(tracker: Record<string, TrackerEntry>, slug: string): string[] {
  return Object.keys(tracker)
    .filter((t) => tracker[t].epic === slug)
    .sort();
}

/**
 * `371`: the end boundary moves the epic's decided post-mortem items to `post-mortem-archive.json`.
 * Its own lock, after the boundary's state write; a failure is reported, never thrown, since the
 * boundary is already claimed, and the next `boundary <slug> end` (it archives on `already-ran` too)
 * retries it.
 */
function archiveDecided(projectRoot: string, slug: string): PostMortemArchiveOutcome {
  try {
    return { moved: archivePostMortem(projectRoot, slug) };
  } catch (err) {
    return { error: (err as Error).message, slug };
  }
}

/** `<epic dir>/boundary/<phase>-<n>`, one past the highest run on disk. Never reuses a folder. */
function nextRunDir(epicDir: string, phase: EpicBoundaryPhase): string {
  const parent = path.join(epicDir, BOUNDARY_DIR);
  const pattern = new RegExp(`^${phase}-(\\d+)$`);
  let used: number[] = [];
  try {
    used = fs.readdirSync(parent).map((name) => Number(pattern.exec(name)?.[1] ?? 0));
  } catch {
    // no run yet
  }
  return path.join(parent, `${phase}-${Math.max(0, ...used) + 1}`);
}

/**
 * The scope for one run, relative to the git root. A Touched surfaces entry names a project path
 * first and a repository path otherwise; `surfacePath` already refused `..`, so neither can leave
 * the git root.
 */
function buildScope(root: string, phase: EpicBoundaryPhase, commit: string | undefined, tasks: string[]): string[] {
  const { base, prefix } = scopeBase(root);
  const changed = phase === "end" && commit ? changedSince(root, commit) : null;
  const surfaces = (names: string[]) =>
    touchedSurfaces(root, names).map((p) => (isFile(path.join(root, p)) ? path.posix.join(prefix, p) : p));
  if (changed) return scopeEntries(base, changed);
  if (phase !== "end") return scopeEntries(base, surfaces(tasks));
  // `210`: no base. Each merged task's recorded landing commit says exactly what it changed; a task
  // without one (or whose commit can't be diffed) still contributes its touched surfaces.
  const tracker = readTaskTracker(root);
  const landed: string[] = [];
  const unlanded: string[] = [];
  for (const task of tasks) {
    const sha = tracker[task]?.landing?.result === "merged" ? tracker[task].landing.sha : undefined;
    const files = sha ? changedByCommit(root, sha) : null;
    if (files) landed.push(...files);
    else unlanded.push(task);
  }
  return scopeEntries(base, [...landed, ...surfaces(unlanded)]);
}

/**
 * Record HEAD of the main checkout as the epic's base when it has none, so an end list configured
 * later still has a real base. Called when a task of the epic is first claimed, never at open: the
 * start boundary records its own start-moment base, which an earlier one would pre-empt. Never moves a recorded base; a failure to read git records nothing.
 */
export function recordEpicBase(projectRoot: string, slug: string): void {
  // `235`: a task scope has no boundaries, so no base either.
  if (isTaskScope(slug)) return;
  const absoluteRoot = path.resolve(projectRoot);
  const current = readEpicState(absoluteRoot, slug);
  if (!current || current.boundaries?.base) return;
  const head = git(mainCheckoutRoot(absoluteRoot), ["rev-parse", "HEAD"])?.trim();
  if (!head) return;
  updateState(absoluteRoot, slug, (state) => {
    const boundaries = (state.boundaries ??= {});
    boundaries.base ??= head;
  });
}

/**
 * Decide, claim and scope one boundary. Throws on an unknown epic or a bad phase. Both lists empty
 * writes nothing. An empty start list with a non-empty end list still records the base commit at
 * the start moment, without claiming a run, so the end scope works.
 *
 * `force` re-runs a boundary already claimed, whatever the epic's state now; on one never claimed
 * it changes nothing, so it can't start a boundary that was not due. A re-run keeps the base.
 */
export function runEpicBoundary(
  projectRoot: string,
  slug: string,
  phase: EpicBoundaryPhase,
  options: { force?: boolean } = {}
): EpicBoundaryResult {
  if (phase !== "start" && phase !== "end") throw new Error(`"${String(phase)}" is not a boundary (start or end)`);
  // A relative CLAUDE_PROJECT_DIR passes through mainCheckoutRoot unchanged; the printed path must not.
  const absoluteRoot = path.resolve(projectRoot);
  const dir = epicDirFor(absoluteRoot, slug);
  if (!dir || !readEpicState(absoluteRoot, slug)) throw new Error(`no epic "${slug}"`);
  // `235`: a task scope has no start or end boundary; nothing is claimed or written.
  if (isTaskScope(slug)) return { outcome: "none", reason: "a task scope has no boundaries" };
  const root = mainCheckoutRoot(absoluteRoot);
  const { managerStart, managerEnd } = resolveSkillLists(readConfig(root));
  const skills = phase === "start" ? managerStart : managerEnd;
  if (!skills.length && (phase === "end" || !managerEnd.length)) {
    // `371`: no end list still archives the decided post-mortem items once the epic is finished
    if (phase !== "end") return { outcome: "none" };
    const state = readEpicState(absoluteRoot, slug);
    const tracker = readTaskTracker(root);
    if (!state || endBlocker(state, dir, epicTasks(tracker, slug), tracker)) return { outcome: "none" };
    return { outcome: "none", archive: archiveDecided(absoluteRoot, slug) };
  }

  const result = updateState<EpicBoundaryResult>(absoluteRoot, slug, (state) => {
    const claimed = skills.length ? state.boundaries?.[phase] : undefined;
    if (claimed && !options.force) return { outcome: "already-ran", at: claimed.at };

    const tracker = readTaskTracker(root);
    const tasks = epicTasks(tracker, slug);
    const boundaries = (state.boundaries ??= {});

    if (!claimed) {
      const reason =
        phase === "start" ? startBlocker(root, state, tasks, tracker) : endBlocker(state, dir, tasks, tracker);
      if (reason) return skills.length ? { outcome: "not-due", reason } : { outcome: "none" };
      if (phase === "start" && !boundaries.base) {
        const head = git(root, ["rev-parse", "HEAD"])?.trim();
        if (head) boundaries.base = head;
      }
    }
    if (!skills.length) return { outcome: "none" };

    const entries = buildScope(root, phase, boundaries.base, tasks);
    const runDir = nextRunDir(dir, phase);
    fs.mkdirSync(runDir, { recursive: true });
    const scopeFile = path.join(runDir, SCOPE_FILE);
    fs.writeFileSync(scopeFile, entries.length ? `${entries.join("\n")}\n` : "");
    boundaries[phase] = { at: new Date().toISOString() };
    return { outcome: "run", skills, scopeFile, paths: entries.length };
  });
  if (phase === "end" && (result.outcome === "run" || result.outcome === "already-ran"))
    return { ...result, archive: archiveDecided(absoluteRoot, slug) };
  return result;
}

/**
 * `371`: the archive's own line, printed after the boundary line; nothing when nothing was decided.
 * Separate so the boundary line reads exactly as before, `already ran` included.
 */
export function formatArchiveLine(archive: PostMortemArchiveOutcome | undefined): string | null {
  if (!archive) return null;
  if ("error" in archive)
    return `Maestro epic: post-mortem archive NOT done: ${archive.error}; run boundary ${archive.slug} end again to retry`;
  return archive.moved
    ? `Maestro epic: ${archive.moved} decided post-mortem item(s) moved to post-mortem-archive.json`
    : null;
}

/** The boundary line, unchanged by `371`. */
function boundaryLine(result: EpicBoundaryResult): string {
  switch (result.outcome) {
    case "none":
      return `Maestro epic: boundary has nothing to run${result.reason ? ` (${result.reason})` : ""}`;
    case "not-due":
      return `Maestro epic: boundary not due: ${result.reason}`;
    case "already-ran":
      return `Maestro epic: boundary already ran at ${result.at}`;
    case "run":
      return `Maestro epic: boundary due: run ${result.skills.join(", ")} with scope file ${result.scopeFile} (${result.paths} paths)`;
  }
}

/**
 * What `maestro-epic.cjs boundary` prints: the boundary line, then (`371`) the post-mortem archive line
 * on its own line when the end boundary moved items or failed to.
 */
export function formatBoundary(result: EpicBoundaryResult): string {
  const archive = result.outcome === "not-due" ? null : formatArchiveLine(result.archive);
  return archive ? `${boundaryLine(result)}\n${archive}` : boundaryLine(result);
}
