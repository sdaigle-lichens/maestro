// Guards on the path that LANDS a finished task (`170`): the epic report and the task-status merge.
//
// In the worktree-handoff-fixes epic most failures were in landing, not building: done reports
// that named no commit, a main checkout left on a task branch (so one task merged into another
// task's branch), merges nobody verified, and a `git switch` back to the default branch that died
// halfway on sandbox-read-only paths. Prose told workers what to do; this module is what the scripts
// now enforce instead.
//
//   * `checkReportCommit` — a report for a task that is done must name a commit that exists and is
//     on the task's branch (`task-NNN`), or on the default branch once that branch is merged away.
//   * `checkTargetCheckout` — `merge` runs only into a checkout that is on the default branch with a
//     clean tracked tree; Maestro's own tracker and epic state files do not count as dirt.
//   * `unwritablePaths` — the paths a `git switch` would rewrite that this process cannot write (the
//     sandbox's read-only mounts), checked BEFORE switching so a switch never stops halfway.
//   * `overwrittenByMerge` (`173`) — locally modified files the merge would overwrite, each compared
//     with the branch's copy, so `merge` refuses with their names and the resolving commands instead
//     of git's bare error; it never discards or stashes anything itself.
//   * `mergeTaskTrackers` (`173`) — a three-way merge of the task tracker, so the tracker change a
//     task committed on its branch lands even while the main checkout's tracker has moved on.
//
// Path bases (`173`). The Maestro project may sit BELOW the git top level (`<top>/sub`), so two bases
// exist and every path here is in exactly one of them:
//   * a repo path (`rel`) is relative to the git top level, forward slashes: the form
//     `git diff --name-only`, `ls-files --full-name`, `ls-tree --full-tree` and `<rev>:<path>` use, and
//     the form every refusal names. A repo path touches the filesystem only joined onto `top`
//     (`gitTopLevel`), never onto the project directory.
//   * a project path is relative to the project directory (Maestro's own `.claude/...` layout). It
//     becomes a repo path only through an explicit conversion: `projectPrefixFor` (the project's
//     `git rev-parse --show-prefix`) or `trackerRelPath`.
// Git commands may run from either directory; only their output's base matters, and each call below
// asks for the top-level form.
//
// Project-agnostic: names no language, package manager or test runner. The git runner is INJECTED
// (`(cwd, args) => { ok, out }`), as in `worktree-footprint.ts`: a core module may not import
// `child_process`, so each CLI owns its spawn. `fs`/`path` only, so it rides in the
// maestro-session and maestro-epic bundles without `node:sqlite`.

import fs from "node:fs";
import path from "node:path";
import { newestLanding } from "./landing-record.js";
import { realPathOrResolved, shellQuoteIfNeeded } from "./runtime-helpers.js";
import { worktreeBranchFor } from "./worktree.js";
import type { GitRunner } from "./worktree-footprint.js";

export type { GitRunner };

// ── the default branch ──────────────────────────────────────────────────────

/**
 * The repository's default branch: what `origin/HEAD` points at, and nothing else, or `null` when
 * `origin/HEAD` is unset. Never guessed (no fallback to a local `main` or `master`, which would land
 * task work in main when the remote's default is `dev`): a caller with `null` refuses and says why,
 * with `originHeadUnsetMessage`.
 */
export function defaultBranch(git: GitRunner, root: string): string | null {
  const remote = git(root, ["symbolic-ref", "--quiet", "--short", "refs/remotes/origin/HEAD"]);
  if (remote.ok && remote.out.trim()) {
    const name = remote.out.trim().replace(/^origin\//, "");
    if (name) return name;
  }
  return null;
}

/**
 * Why a landing step refused for want of a default branch, and how the user fixes the clone.
 * Maestro has no setting for this: the one source is `origin/HEAD`.
 */
export function originHeadUnsetMessage(root: string): string {
  return (
    `origin/HEAD is not set in ${root}, so the default branch cannot be determined (Maestro never guesses main or master). ` +
    `Set it with \`git remote set-head origin --auto\`, or \`git remote set-head origin <branch>\` when your team integrates into a branch other than the remote's default`
  );
}

/** The branch `root` has checked out, or `null` on a detached HEAD (or outside a repository). */
export function currentBranch(git: GitRunner, root: string): string | null {
  const r = git(root, ["symbolic-ref", "--quiet", "--short", "HEAD"]);
  return r.ok && r.out.trim() ? r.out.trim() : null;
}

// ── Maestro's own state files ───────────────────────────────────────────────

/**
 * Paths Maestro itself writes during a run in the main checkout, which other live sessions keep
 * changing too: the task tracker and task files, and the epics' state, EPIC.md and inbox (`235`: and the
 * task scopes' state and inbox). They never
 * make a checkout "dirty" for the merge guard.
 */
export const MAESTRO_STATE_DIRS: readonly string[] = [
  ".claude/maestro-tasks/",
  ".claude/epics/",
  ".claude/managed-tasks/",
];

/** A path in the form git names it: forward slashes, no leading `./`. */
function repoPathForm(p: string): string {
  return p.replace(/\\/g, "/").replace(/^\.\//, "");
}

/** `projectPrefix` as the start of a repo path: `""` at the top level, else `"sub/proj/"` (one slash). */
function scopeOf(projectPrefix: string): string {
  const prefix = repoPathForm(projectPrefix).replace(/\/*$/, "");
  return prefix ? `${prefix}/` : "";
}

/**
 * True iff `rel` (forward slashes, relative to the git top level) is under one of
 * `MAESTRO_STATE_DIRS` of the project at `projectPrefix` below the top level (`""` when the project
 * is the top level; `"sub/"` for a project in `sub/`, see `projectPrefixFor`). `173`: git names
 * paths from the top level, so a project below it must be matched with its prefix.
 */
export function isMaestroStatePath(rel: string, projectPrefix = ""): boolean {
  const p = repoPathForm(rel);
  const scoped = scopeOf(projectPrefix);
  return MAESTRO_STATE_DIRS.some((d) => p.startsWith(`${scoped}${d}`) || `${p}/` === `${scoped}${d}`);
}

/**
 * `173`: the project's path below the git top level, as git reports it for `root`
 * (`git rev-parse --show-prefix`): `""` at the top level, `"sub/proj/"` for a nested project. Git
 * resolves symlinks itself, so a symlinked temp dir or checkout path never skews it. `""` when git
 * cannot answer.
 */
export function projectPrefixFor(git: GitRunner, root: string): string {
  const r = git(root, ["rev-parse", "--show-prefix"]);
  return r.ok ? r.out.trim() : "";
}

/**
 * `git diff --name-only` with its output pinned to repo paths (relative to the git top level) from
 * any cwd: a user's `diff.relative=true` would otherwise make it cwd-relative, and restrict it to the
 * cwd. `-c` rather than `--no-relative` so an older git accepts it too.
 */
const REPO_DIFF_NAMES: readonly string[] = ["-c", "diff.relative=false", "diff", "--name-only", "--no-renames", "-z"];

/**
 * Tracked paths with staged or unstaged changes in `root` (against HEAD), relative to the git top
 * level, Maestro's state files excepted. `git diff --name-only` rather than `status --porcelain`: an
 * injected runner may trim its output, which would eat porcelain's leading status column; a
 * NUL-separated name list survives it.
 */
export function dirtyTrackedPaths(git: GitRunner, root: string): string[] | null {
  const r = git(root, [...REPO_DIFF_NAMES, "HEAD", "--"]);
  if (!r.ok) return null;
  const prefix = projectPrefixFor(git, root);
  return [
    ...new Set(
      r.out
        .split("\0")
        .map((rel) => rel.trim())
        .filter((rel) => rel !== "")
    ),
  ].filter((rel) => !isMaestroStatePath(rel, prefix));
}

/**
 * Untracked, not ignored paths in `root`, relative to the git top level (`--full-name`, the form
 * `dirtyTrackedPaths` uses), Maestro's state files excepted.
 */
export function untrackedPaths(git: GitRunner, root: string): string[] {
  const listed = untrackedFiles(git, root);
  if (!listed) return [];
  const prefix = projectPrefixFor(git, root);
  return listed.filter((rel) => !isMaestroStatePath(rel, prefix));
}

/**
 * `213`: the one untracked listing, `git ls-files --others --exclude-standard --full-name -z` run in
 * `cwd`: untracked, not ignored files as repo paths (relative to the git top level), empty names
 * dropped. `extra` is appended (more flags, or `--` and pathspecs). Null when git fails.
 */
export function untrackedFiles(git: GitRunner, cwd: string, extra: readonly string[] = []): string[] | null {
  const r = git(cwd, ["ls-files", "--others", "--exclude-standard", "--full-name", "-z", ...extra]);
  return r.ok ? r.out.split("\0").filter((rel) => rel !== "") : null;
}

// ── bookkeeping the main checkout carries (`209`) ───────────────────────────

/**
 * The bookkeeping paths a merge commits for the user, in one separate commit, before it merges:
 * the shared task tracker (`.claude/maestro-tasks/status.json`, named by `trackerRel`), everything
 * under `.claude/epics/` (EPIC.md, state.json, inbox files), `235`'s `.claude/managed-tasks/` and everything under `scribe-output/`
 * (code-graph's graphs). Nothing else is bookkeeping: a task file, a skill or a settings file is
 * the user's to commit.
 *
 * One of three bookkeeping lists, kept apart on purpose (`364`). This one is the narrowest: what a merge may
 * commit FOR the user, so a task file stays out. `merge-trust.ts`'s `isBookkeepingMove` also accepts task
 * files and `status.json` (a default branch may move them without voiding a test record), and
 * `epic-boundary.ts`'s `BOOKKEEPING` drops all of `.claude/maestro-tasks/` from an epic's changed files.
 * Widening this list to either would commit the user's own files in a merge.
 */
export const BOOKKEEPING_DIRS: readonly string[] = [".claude/epics/", ".claude/managed-tasks/", "scribe-output/"];

const REVIEW_BRIEF = /(?:^|\/)[^/]+\.review(?:-\d+)?\.md$/;

/** Whether the repo path `rel` is bookkeeping (see `BOOKKEEPING_DIRS`) of the project at `projectPrefix`. */
export function isBookkeepingPath(rel: string, projectPrefix: string, trackerRel: string): boolean {
  const p = repoPathForm(rel);
  if (p === trackerRel) return true;
  const scoped = scopeOf(projectPrefix);
  // `212`: a task's review brief (`<task>.review.md`, `<task>.review-N.md`) is bookkeeping; the task file itself is not.
  if (REVIEW_BRIEF.test(p) && p.startsWith(`${scoped}.claude/maestro-tasks/`)) return true;
  return BOOKKEEPING_DIRS.some((d) => p.startsWith(`${scoped}${d}`));
}

/**
 * Every bookkeeping path in the checkout `top` with a change (tracked, staged or not, or untracked and
 * not ignored), repo paths sorted. Read at the top level so a project below it sees the whole list.
 */
export function bookkeepingChanges(git: GitRunner, top: string, projectPrefix: string, trackerRel: string): string[] {
  const dirty = git(top, [...REPO_DIFF_NAMES, "HEAD", "--"]);
  const names = [...(dirty.ok ? dirty.out.split("\0") : []), ...(untrackedFiles(git, top) ?? [])];
  return [...new Set(names.map((rel) => rel.trim()).filter((rel) => rel !== ""))]
    .filter((rel) => isBookkeepingPath(rel, projectPrefix, trackerRel))
    .sort();
}

/** The subject of the commit `merge` makes of the bookkeeping, naming the branch it is about to merge. */
export function bookkeepingSubject(branch: string): string {
  return `chore: bookkeeping before merging ${branch}`;
}

// ── the merge target ────────────────────────────────────────────────────────

export type TargetCheckoutVerdict =
  | { ok: true; branch: string; defaultBranch: string; untracked: string[]; tolerated: string[] }
  | {
      ok: false;
      kind: "detached" | "mid-merge" | "no-default" | "not-default" | "dirty" | "unreadable";
      message: string;
      branch: string | null;
      defaultBranch: string | null;
      paths: string[];
    };

/**
 * Whether `root` (the main checkout) may receive a merge: not detached, not mid-merge, on the
 * default branch, and no tracked changes outside Maestro's state files. Untracked files do not
 * refuse (git's own untracked-collision check, and `merge`'s, cover the files that matter); they are
 * returned so the caller can say the verified tree held them. `192`: tracked changes `tolerate`
 * accepts (the project's auto-commit paths) do not refuse either; they are returned as `tolerated`,
 * and a `dirty` refusal lists only the others.
 */
export function checkTargetCheckout(
  git: GitRunner,
  root: string,
  options: { tolerate?: (rel: string) => boolean; bookkeeping?: (rel: string) => boolean } = {}
): TargetCheckoutVerdict {
  const branch = currentBranch(git, root);
  const def = defaultBranch(git, root);
  const no = (kind: Extract<TargetCheckoutVerdict, { ok: false }>["kind"], message: string, paths: string[] = []) =>
    ({ ok: false, kind, message, branch, defaultBranch: def, paths }) as const;
  if (!branch)
    return no("detached", `the main checkout (${root}) is on a detached HEAD — check out the base branch first`);
  if (git(root, ["rev-parse", "-q", "--verify", "MERGE_HEAD"]).ok)
    return no("mid-merge", `the main checkout (${root}) is in the middle of a merge — finish or abort it first`);
  if (!def) return no("no-default", originHeadUnsetMessage(root));
  if (branch !== def)
    return no(
      "not-default",
      `the main checkout (${root}) is on branch ${branch}, not the default branch ${def} (origin/HEAD) — a merge here would land in ${branch}`
    );
  const all = dirtyTrackedPaths(git, root);
  if (all === null) return no("unreadable", `could not read the status of ${root}`);
  const tolerated = options.tolerate ? all.filter(options.tolerate) : [];
  // `209`: bookkeeping is committed by the merge itself, so it never makes the checkout "dirty".
  const dirty = all.filter((rel) => !tolerated.includes(rel) && !(options.bookkeeping && options.bookkeeping(rel)));
  if (dirty.length)
    return no(
      "dirty",
      `the main checkout (${root}) has uncommitted changes to ${dirty.length} tracked path(s) (e.g. ${dirty[0]}) — commit, stash or discard them first (Maestro's .claude/maestro-tasks/, .claude/epics/ and .claude/managed-tasks/ files and scribe-output/ do not count)`,
      dirty
    );
  return { ok: true, branch, defaultBranch: def, untracked: untrackedPaths(git, root), tolerated };
}

// ── switching back to the default branch ────────────────────────────────────

function nearestExistingDir(abs: string): string {
  let dir = path.dirname(abs);
  while (!fs.existsSync(dir)) {
    const up = path.dirname(dir);
    if (up === dir) break;
    dir = up;
  }
  return dir;
}

function writable(abs: string): boolean {
  try {
    fs.accessSync(abs, fs.constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

/**
 * Of the repo paths `rels` (relative to the git top level `top`, as `pathsChangedBetween` returns
 * them) that a checkout would rewrite, those this process cannot write: the file itself or the
 * directory git must unlink it from or create it in. The sandbox's read-only mounts answer `EROFS`
 * here, so a switch that would stop halfway is caught before it runs. `173`: `top` is the git top
 * level, NOT the project directory: joining a repo path onto a project below the top level checks a
 * path that does not exist (`sub/sub/...`) and passes, and `git switch` then only warns and leaves
 * the file behind.
 */
export function unwritablePaths(top: string, rels: string[]): string[] {
  const out: string[] = [];
  for (const rel of rels) {
    const abs = path.join(top, rel);
    const exists = fs.existsSync(abs);
    const dir = exists ? path.dirname(abs) : nearestExistingDir(abs);
    if ((exists && !writable(abs)) || !writable(dir)) out.push(rel);
  }
  return out;
}

/**
 * The repo paths (relative to the git top level, whatever `root` is) a checkout from `from` to `to`
 * rewrites (`git diff --name-only -z from to --`), or `null`. `314`: the closing `--` keeps a revision
 * that is also a tracked path (a default branch `dev` beside a `dev/` folder) from being refused as
 * ambiguous.
 */
export function pathsChangedBetween(git: GitRunner, root: string, from: string, to: string): string[] | null {
  const r = git(root, [...REPO_DIFF_NAMES, from, to, "--"]);
  if (!r.ok) return null;
  return r.out.split("\0").filter((rel) => rel !== "");
}

/**
 * The exact command the USER runs with `!` to switch `root` to `branch` themselves. Without
 * `--no-overwrite-ignore` git overwrites an ignored local file without asking (`192`).
 */
export function switchCommandFor(root: string, branch: string): string {
  return `! git -C ${shellQuoteIfNeeded(root)} switch --no-overwrite-ignore ${shellQuoteIfNeeded(branch)}`;
}

// ── local changes the merge would overwrite (`173`) ─────────────────────────

/** The repository's top level for `root` (`git rev-parse --show-toplevel`), else `root` itself. */
export function gitTopLevel(git: GitRunner, root: string): string {
  const r = git(root, ["rev-parse", "--show-toplevel"]);
  return r.ok && r.out.trim() ? r.out.trim() : root;
}

/**
 * The task tracker (`<project>/.claude/maestro-tasks/status.json`) as a path relative to the git top
 * level `top`, forward slashes: the form `git diff --name-only` prints and `git show <rev>:<path>`
 * takes. The project may sit below the top level, so it is never assumed to be the top level itself.
 */
export function trackerRelPath(top: string, projectRoot: string): string {
  // Both resolved: git prints the top level with symlinks resolved (a temp dir on macOS), and the
  // project root may still carry them.
  return path
    .relative(
      realPathOrResolved(top),
      path.join(realPathOrResolved(projectRoot), ".claude", "maestro-tasks", "status.json")
    )
    .split(path.sep)
    .join("/");
}

/** Tracked paths with staged or unstaged changes against HEAD in `top`, Maestro's state included. */
export function locallyModifiedPaths(git: GitRunner, top: string): string[] | null {
  const r = git(top, [...REPO_DIFF_NAMES, "HEAD", "--"]);
  if (!r.ok) return null;
  return [...new Set(r.out.split("\0").filter((rel) => rel !== ""))];
}

export interface OverwrittenPath {
  /** Relative to the git top level, forward slashes. */
  rel: string;
  /** True iff the branch has a copy and the working copy is byte-for-byte that copy. */
  matchesBranch: boolean;
  /** `201`: false when the branch has no copy of the file (absent is never "identical"). Absent means true. */
  onBranch?: boolean;
  /** `201`: false when HEAD has no copy: the file is new in this checkout (staged or untracked). Absent means true. */
  inHead?: boolean;
}

/**
 * The working copy's blob id for `rel` (`git hash-object`, which applies the same clean filters a
 * commit would), or null when the file is absent. Compared with the branch's blob id, never with
 * text an injected runner may have trimmed.
 */
function workingBlob(git: GitRunner, top: string, rel: string): string | null {
  if (!fs.existsSync(path.join(top, rel))) return null;
  const r = git(top, ["hash-object", "--", rel]);
  return r.ok ? r.out.trim() : null;
}

function branchBlob(git: GitRunner, top: string, branch: string, rel: string): string | null {
  const r = git(top, ["rev-parse", "--verify", "--quiet", `${branch}:${rel}`]);
  return r.ok && r.out.trim() ? r.out.trim() : null;
}

/** Whether each repo-relative path's working copy in `top` is the branch's copy. */
export function compareWithBranch(git: GitRunner, top: string, branch: string, rels: string[]): OverwrittenPath[] {
  return rels.map((rel) => {
    const mine = workingBlob(git, top, rel);
    const theirs = branchBlob(git, top, branch, rel);
    const inHead = git(top, ["rev-parse", "--verify", "--quiet", `HEAD:${rel}`]);
    return {
      rel,
      matchesBranch: theirs !== null && mine === theirs,
      onBranch: theirs !== null,
      inHead: inHead.ok && inHead.out.trim() !== "",
    };
  });
}

/**
 * The locally modified tracked files in `top` that merging `branch` would write: changed on the
 * branch since its merge base with HEAD (`git diff HEAD...branch`) and changed in the working tree
 * or index. Git refuses such a merge with "Your local changes ... would be overwritten"; this names
 * them first. Paths in `except` (the task tracker, which `merge` merges itself) are left out.
 * `null` when git cannot answer.
 */
export function overwrittenByMerge(
  git: GitRunner,
  top: string,
  branch: string,
  except: readonly string[] = []
): OverwrittenPath[] | null {
  const local = locallyModifiedPaths(git, top);
  const theirs = git(top, [...REPO_DIFF_NAMES, `HEAD...${branch}`, "--"]);
  if (local === null || !theirs.ok) return null;
  const onBranch = new Set(theirs.out.split("\0").filter((rel) => rel !== ""));
  const hits = local.filter((rel) => onBranch.has(rel) && !except.includes(rel)).sort();
  return compareWithBranch(git, top, branch, hits);
}

/**
 * The file names in git's own "Your local changes to the following files would be overwritten by
 * merge:" error (one tab-indented path per line, until the "Please commit" line), or `[]`. The
 * fallback for a file rewritten after `overwrittenByMerge` looked (a background tool racing the merge).
 */
export function parseOverwriteError(text: string): string[] {
  const m = /local changes to the following files would be overwritten[^\n]*\n((?:[ \t]+\S[^\n]*\n?)+)/i.exec(text);
  if (!m) return [];
  return (m[1] as string)
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
}

/**
 * The body of `merge`'s refusal over locally modified files: each file and whether it matches the
 * branch's copy, then a pointer to `merge-plan` (`212`), which owns the steps: it classifies every
 * local change and prints each step's exact, quoted command. Nothing is run here.
 */
export function formatOverwriteRefusal(
  top: string,
  branch: string,
  files: OverwrittenPath[],
  planCommand: string
): string {
  // `201`: a file new in this checkout is committed, never restored (restoring deletes it); a file
  // the branch has no copy of is never "identical".
  const describe = (f: OverwrittenPath): string => {
    if (f.inHead === false) return "new in this checkout (not in HEAD)";
    if (f.onBranch === false) return `${branch} has no copy of it (a change of its own)`;
    return f.matchesBranch
      ? `identical to ${branch}'s copy (restoring it loses nothing)`
      : `DIFFERENT from ${branch}'s copy (a change of its own)`;
  };
  const lines = files.map((f) => `  ${f.rel} — ${describe(f)}`);
  return (
    `${lines.join("\n")}\n` +
    `Nothing was restored, stashed, committed or discarded by this command. Run \`${planCommand}\` (read-only) for the steps that resolve each file: ` +
    `the land-the-task skill runs them after one approval. Top level: ${top}`
  );
}

// ── the task tracker's own merge (`173`) ────────────────────────────────────

export type TrackerMap = Record<string, Record<string, unknown>>;

/** `text` parsed as a tracker map, `{}` for anything that is not a JSON object. */
export function parseTracker(text: string | null | undefined): TrackerMap {
  if (!text) return {};
  try {
    const data: unknown = JSON.parse(text);
    return data && typeof data === "object" && !Array.isArray(data) ? (data as TrackerMap) : {};
  } catch {
    return {};
  }
}

const sameEntry = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Three-way merge of two task trackers that both moved on from `base`, task by task. A task only one
 * side changed takes that side's entry (a removal included). A task both sides changed keeps both
 * sides' fields (`ours` winning a disagreement), and is `done` when either side says so: a task is
 * never un-done by a merge. `ready`/`blocked` and `blockedBy` come out stale-but-harmless; the
 * caller recomputes the cascade from the task files (`sync`/`markMerged`) right after.
 */
export function mergeTaskTrackers(base: TrackerMap, ours: TrackerMap, theirs: TrackerMap): TrackerMap {
  const out: TrackerMap = {};
  for (const key of new Set([...Object.keys(ours), ...Object.keys(theirs)])) {
    const o = ours[key];
    const t = theirs[key];
    const b = base[key];
    let entry: Record<string, unknown> | undefined;
    if (sameEntry(o, t) || sameEntry(t, b)) entry = o;
    else if (sameEntry(o, b)) entry = t;
    else if (!o || !t) entry = o ?? t;
    else {
      entry = { ...t, ...o };
      if (o.status === "done" || t.status === "done") entry.status = "done";
      // `192`: the landing result is the later of the two sides, by its time.
      const landing = newestLanding(o.landing, t.landing);
      if (landing !== undefined) entry.landing = landing;
    }
    if (entry) out[key] = entry;
  }
  return out;
}

/** Whether `rev`'s committed tracker at `rel` marks `task` done. */
export function trackerMarksDone(git: GitRunner, top: string, rev: string, rel: string, task: string): boolean {
  const r = git(top, ["show", `${rev}:${rel}`]);
  return r.ok && parseTracker(r.out)[task]?.status === "done";
}

// ── the epic report ─────────────────────────────────────────────────────────

/**
 * Commit-SHA candidates in free text: 7 to 40 hex characters, either case, standing alone (not part
 * of a longer word, number or identifier). Each is only a CANDIDATE: git decides whether it is a
 * commit. git resolves uppercase hex too; candidates are lowercased, so `DEADBEEF1` and `deadbeef1`
 * are one candidate.
 */
const SHA_CANDIDATE = /(?<![0-9A-Za-z_])[0-9a-fA-F]{7,40}(?![0-9A-Za-z_])/g;

/** Distinct SHA candidates in `body`, lowercased, in order of first appearance. */
export function shaCandidates(body: string): string[] {
  return [...new Set((body.match(SHA_CANDIDATE) ?? []).map((c) => c.toLowerCase()))];
}

/**
 * A line that declares the task done: an `Outcome:` or `Status:` label (markdown emphasis, a list
 * bullet or a heading mark allowed around it) whose value starts with done, complete, completed or
 * finished. `Outcome: blocked`, `Outcome: partial` and a sentence merely containing "done" do not.
 */
const DONE_LINE = /^[\s>*_#-]*(?:outcome|status)[\s*_]*:[\s*_]*(?:done|complete|completed|finished)\b/im;

/** True iff `body` has a line declaring the task done (see `DONE_LINE`). */
export function declaresDone(body: string): boolean {
  return DONE_LINE.test(body);
}

/**
 * `221`: the body starts with `Merge request:` (markdown emphasis or a heading mark allowed before
 * it), the report a containerized worker sends to ask the host to merge. It names the commit to merge.
 */
const MERGE_REQUEST_START = /^[\s>*_#-]*merge request[\s*_]*:/i;

export function isMergeRequestReport(body: string): boolean {
  return MERGE_REQUEST_START.test(body);
}

export type ReportCommitVerdict =
  | { ok: true; checked: false }
  | { ok: true; checked: true; sha: string; on: string }
  | { ok: false; missing: "no-sha" | "no-such-commit" | "not-on-branch"; message: string };

function isAncestor(git: GitRunner, root: string, a: string, b: string): boolean {
  return git(root, ["merge-base", "--is-ancestor", a, b]).ok;
}

/**
 * `191`: the default branch as this checkout can see it, as revisions to exclude from a task's range:
 * the launch base (`defaultRef`, a container's host commit), the local default branch and its
 * remote-tracking ref. A rebase onto a main newer than the launch base makes the base alone too old a
 * cut: the commits it pulled in are on main and are not the task's. Unresolvable names are dropped;
 * an unresolvable `defaultRef` yields `null` (nothing can be measured).
 */
function exclusionsFor(
  git: GitRunner,
  root: string,
  def: string,
  branch: string,
  defaultRef?: string
): string[] | null {
  const resolves = (rev: string) => git(root, ["rev-parse", "--verify", "--quiet", `${rev}^{commit}`]).ok;
  const out: string[] = [];
  if (defaultRef) {
    if (!resolves(defaultRef)) return null;
    out.push(defaultRef);
  }
  for (const rev of [`refs/heads/${def}`, `refs/remotes/origin/${def}`]) if (resolves(rev)) out.push(rev);
  // A container's view of the default branch can be older than the host's (a host ref replaced by
  // rename stays stale in a running container), so the commit the worker rebased onto is read from the
  // branch's own reflog too (`logs` is writable and appended in place, so it is current).
  for (const onto of rebaseTargets(git, root, branch)) if (resolves(onto)) out.push(onto);
  // `200`: a `git merge main` inside the container pulls in the same commits; the reflog records it as
  // `merge main: ...`, and the merged-in tip (the merge's second parent, or the fast-forward's new tip) is main's.
  for (const tip of mergedDefaultTips(git, root, def, branch)) if (resolves(tip)) out.push(tip);
  return out.length ? out : null;
}

/**
 * The commits `branch` was rebased onto, from its reflog (`rebase (finish): refs/heads/B onto <sha>`),
 * except a rebase onto a commit the branch already had (an interactive rebase of its own commits): that
 * target is the task's own work, not something pulled in from the default branch.
 */
function rebaseTargets(git: GitRunner, root: string, branch: string): string[] {
  const r = git(root, ["reflog", "show", "--format=%H\t%gs", `refs/heads/${branch}`, "--"]);
  if (!r.ok) return [];
  const entries = r.out
    .split("\n")
    .map((l) => l.split("\t"))
    .filter((p) => p.length >= 2 && p[0].trim() !== "");
  const out: string[] = [];
  entries.forEach(([, subject], i) => {
    const m = /^rebase \(finish\): .* onto ([0-9a-f]{40})\s*$/.exec(subject.trim());
    if (!m) return;
    const before = entries[i + 1]?.[0]?.trim();
    if (before && isAncestor(git, root, m[1], before)) return;
    out.push(m[1]);
  });
  return out;
}

/**
 * `200`: the tips a `git merge <default branch>` brought into `branch`, from its reflog
 * (`merge main: Merge made by ...`, `merge origin/main: Fast-forward`). A true merge records the merged-in
 * tip as the merge commit's second parent; a fast-forward moved the branch to that tip itself. A merge of
 * any other name (a side branch of the task's own work) is not main's and is never excluded.
 */
function mergedDefaultTips(git: GitRunner, root: string, def: string, branch: string): string[] {
  const r = git(root, ["reflog", "show", "--format=%H\t%gs", `refs/heads/${branch}`, "--"]);
  if (!r.ok) return [];
  const names = new Set([
    def,
    `origin/${def}`,
    `refs/heads/${def}`,
    `refs/remotes/origin/${def}`,
    `remotes/origin/${def}`,
  ]);
  const out: string[] = [];
  for (const line of r.out.split("\n")) {
    const [sha, subject] = line.split("\t");
    const m = /^merge (\S+): /.exec((subject ?? "").trim());
    if (!sha || !m || !names.has(m[1])) continue;
    const second = git(root, ["rev-parse", "--verify", "--quiet", `${sha.trim()}^2`]);
    out.push(second.ok ? second.out.trim() : sha.trim());
  }
  return out;
}

/** Commits on `branch` that none of `exclude` has, newest first; empty when unreadable. */
function ownCommitsOf(git: GitRunner, root: string, exclude: string[], branch: string): string[] {
  const r = git(root, ["rev-list", branch, "--not", ...exclude, "--"]);
  return r.ok
    ? r.out
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean)
    : [];
}

/** True iff commit `sha`'s message names the task: `branch` (task-NNN) as a whole word, or `file`. */
function namesTask(git: GitRunner, root: string, sha: string, branch: string | null, file: string): boolean {
  const r = git(root, ["log", "-1", "--format=%B", sha, "--"]);
  if (!r.ok) return false;
  if (r.out.includes(file)) return true;
  return branch !== null && new RegExp(`(?<![0-9A-Za-z_-])${branch}(?![0-9A-Za-z_])`).test(r.out);
}

function branchExists(git: GitRunner, root: string, branch: string): boolean {
  return git(root, ["rev-parse", "--verify", "--quiet", `refs/heads/${branch}`]).ok;
}

/**
 * Whether a report about `task` may be written. A report needs a commit when its body has a done line
 * (`declaresDone`) or starts `Merge request:` (`isMergeRequestReport`). `221`: the tracker saying `done`
 * no longer makes every report one: a note, an interim or a post-mortem report on a done task is not
 * about a commit, and a container often cannot see the merged one. Such a report must name a commit that:
 *
 *   1. exists (`git rev-parse --verify <sha>^{commit}`), and
 *   2. while `task-NNN` has commits the default branch lacks: is on `task-NNN` and NOT already on
 *      the default branch (that would be the commit the task started from, not one holding its
 *      work); or, when there is no `task-NNN`, or it has no commits of its own (empty, or merged),
 *      is on the default branch AND its message names `task-NNN` or the task file (the
 *      `Merge task-NNN (...)` commit `merge` writes, a squash, a hand-merged or fast-forwarded one).
 *
 * Any candidate that passes is enough. A report that is neither a done nor a merge report passes unchecked.
 *
 * `189`: `defaultRef` is the commit the task branch is measured against instead of the default
 * branch's name: a containerized worker passes the host's commit from its launch, because its own view
 * of the ref can be stale.
 */
export function checkReportCommit(
  git: GitRunner,
  root: string,
  input: { task: string; body: string; trackerDone?: boolean; defaultRef?: string }
): ReportCommitVerdict {
  const base = path.basename(input.task);
  const done = declaresDone(input.body);
  if (!done && !isMergeRequestReport(input.body)) return { ok: true, checked: false };
  const refuse = (missing: Extract<ReportCommitVerdict, { ok: false }>["missing"], why: string) =>
    ({
      ok: false,
      missing,
      message:
        `report REFUSED — "${base}" ${done ? "is done" : "has a merge request"}, but ${why}. A done report and a merge request must name the commit holding the task's work. ` +
        `Commit it on the task branch first (the user approves the commit), put that commit's SHA in the report, then run this again. ` +
        `If this report is only a note, an interim or a post-mortem, leave out its \`Outcome: done\` line and its \`Merge request:\` start: it needs no commit. ` +
        `If the host already merged this task, the merge request is moot: wait for the host's outcome line instead. Nothing was written.`,
    }) as const;

  const candidates = shaCandidates(input.body);
  if (candidates.length === 0) return refuse("no-sha", "the report names no commit SHA");

  const resolved: { short: string; sha: string }[] = [];
  for (const c of candidates) {
    const r = git(root, ["rev-parse", "--verify", "--quiet", `${c}^{commit}`]);
    if (r.ok && r.out.trim()) resolved.push({ short: c, sha: r.out.trim() });
  }
  if (resolved.length === 0) {
    const shown = candidates.slice(0, 3).join(", ");
    return refuse("no-such-commit", `no commit named in it exists in this repository (checked: ${shown})`);
  }

  const branch = worktreeBranchFor(base);
  const def = defaultBranch(git, root);
  const hasBranch = branch !== null && branchExists(git, root, branch);
  // The branch holds work of its own only while it has commits the default branch lacks. An empty
  // branch (created, never committed to) and a merged one both have none, so ancestry cannot tell
  // the task's commits from the base: both fall through to the message rule below.
  // With no default branch there is nothing to measure "beyond" against, so no branch counts as
  // holding work of its own: an empty branch's base commit would pass as the task's. The report is
  // refused below with the set-head fix.
  // `191`: the range excludes everything reachable from the launch base AND from the default branch as
  // this checkout sees it, so a rebase onto a newer main leaves only the task's own commits.
  const exclude = def === null || !hasBranch ? null : exclusionsFor(git, root, def, branch as string, input.defaultRef);
  const own = exclude === null ? [] : ownCommitsOf(git, root, exclude, branch as string);
  const ownCommits = own.length > 0;
  let onDefaultOnly: string | null = null;
  for (const { short, sha } of resolved) {
    if (ownCommits) {
      if (!isAncestor(git, root, sha, branch as string)) continue;
      if (!own.includes(sha)) {
        onDefaultOnly = onDefaultOnly ?? short;
        continue;
      }
      return { ok: true, checked: true, sha, on: branch as string };
    }
    // No branch work to point at: a default-branch commit counts only when its message makes it the
    // task's own (the `Merge task-NNN` commit `merge` writes, or a squash, hand merge or
    // fast-forwarded commit naming task-NNN or the task file). Anything else could be the base.
    if (def !== null && isAncestor(git, root, sha, def) && namesTask(git, root, sha, branch, base))
      return { ok: true, checked: true, sha, on: def };
  }
  const named = resolved.map((r) => r.short).join(", ");
  if (onDefaultOnly)
    return refuse(
      "not-on-branch",
      `commit ${onDefaultOnly} is already on ${def} (origin/HEAD), so it is what ${branch} started from, not a commit with the task's work`
    );
  if (ownCommits) return refuse("not-on-branch", `commit ${named} is not on the task branch ${branch}`);
  if (def === null)
    return refuse(
      "not-on-branch",
      hasBranch
        ? `the task branch ${branch} exists, but there is no default branch to measure it against: ${originHeadUnsetMessage(root)}`
        : `there is no task branch ${branch ?? "(the task has no number)"} and no default branch to look on: ${originHeadUnsetMessage(root)}`
    );
  const where = hasBranch
    ? `the task branch ${branch} has no commits of its own beyond ${def} (origin/HEAD)`
    : `there is no task branch ${branch ?? "(the task has no number)"}`;
  const proof = branch
    ? `the \`Merge ${branch}\` commit or a commit whose message names ${branch} or ${base}`
    : `a commit whose message names ${base}`;
  return refuse(
    "not-on-branch",
    `${where}, and commit ${named} is not ${proof} on ${def} (origin/HEAD; it could be the commit the task started from)`
  );
}

// ── a merge request needs a committed task worktree (`365`) ────────────────

/**
 * `365`: the one definition of the uncommitted `git status --porcelain` lines a task worktree may hold when
 * `merge` (and its sandbox-excluded form `docker-merge`) removes it: the untracked `.claude/maestro.json` copy
 * `worktree` made, or the whole untracked `.claude/` of an ignored-mode install. Every other line, the task's
 * own files under `.claude/maestro-tasks/` (its review brief, notes and request files) included, is
 * uncommitted work that `merge` refuses over. `maestro-task-status.cjs` reads this same function, so the
 * merge-request check below can never tolerate more, or less, than the merge itself.
 */
export function isToleratedWorktreeStatusLine(line: string): boolean {
  return line === "?? .claude/maestro.json" || line === "?? .claude/";
}

/**
 * The path of a `git status --porcelain` (v1) line, as git prints it. The injected runner may trim its
 * output, which drops the leading space of a first line such as ` M a`, so a one-letter status is read
 * too. A line that fits neither form is returned whole, so it is still named (and still refuses).
 */
function statusLinePath(line: string): string {
  const m = /^.. (.+)$/.exec(line) ?? /^\S (.+)$/.exec(line);
  return m ? m[1] : line;
}

export type TaskWorktreeVerdict =
  | { ok: true; worktree: string | null }
  | {
      ok: false;
      kind: "dirty" | "unreadable" | "no-branch";
      worktree: string | null;
      paths: string[];
      message: string;
    };

/**
 * `365`: whether the worktree of `task`'s branch (`task-NNN`) holds no uncommitted change beyond the lines
 * `isToleratedWorktreeStatusLine` accepts. A `Merge request:` report and `approval-request --stop merge` are
 * refused otherwise (`action` picks the wording): `docker-merge` would refuse that worktree, and the run
 * would pay another commit, test and approval round. The commit stop is never checked here: it is asked
 * for with the changes still uncommitted.
 *
 * Fails closed: a task with no number (no branch to find), an unreadable `git worktree list` and an
 * unreadable `git status` all refuse. A branch checked out in no worktree passes: `merge` has no worktree
 * to remove then, and makes no worktree check either. `root` is any checkout of the repository.
 */
export function checkTaskWorktreeCommitted(
  git: GitRunner,
  root: string,
  input: { task: string; action: "report" | "approval-request" }
): TaskWorktreeVerdict {
  const base = path.basename(input.task);
  const branch = worktreeBranchFor(base);
  const asked = input.action === "report" ? "this merge request" : "this merge approval request";
  const head = `${input.action} REFUSED — `;
  const tail = " Nothing was written.";
  if (!branch)
    return {
      ok: false,
      kind: "no-branch",
      worktree: null,
      paths: [],
      message: `${head}"${base}" has no task number, so its task branch and worktree cannot be found to check for uncommitted changes.${tail}`,
    };
  const list = git(root, ["worktree", "list", "--porcelain"]);
  if (!list.ok)
    return {
      ok: false,
      kind: "unreadable",
      worktree: null,
      paths: [],
      message: `${head}could not list the worktrees from ${root} to check ${branch} for uncommitted changes, so ${asked} cannot be checked. Run it again once \`git worktree list\` works there.${tail}`,
    };
  let cur: string | null = null;
  let worktree: string | null = null;
  for (const line of list.out.split("\n")) {
    if (line.startsWith("worktree ")) cur = line.slice("worktree ".length);
    else if (line === `branch refs/heads/${branch}` && cur) {
      worktree = cur;
      break;
    }
  }
  if (!worktree) return { ok: true, worktree: null };
  const status = git(worktree, ["status", "--porcelain"]);
  if (!status.ok)
    return {
      ok: false,
      kind: "unreadable",
      worktree,
      paths: [],
      message: `${head}could not read \`git status\` in the task worktree ${worktree}, so ${asked} cannot be checked for uncommitted changes. Run it again once \`git status\` works there.${tail}`,
    };
  const paths = status.out
    .split("\n")
    .filter((l) => l.trim() !== "" && !isToleratedWorktreeStatusLine(l))
    .map(statusLinePath);
  if (paths.length === 0) return { ok: true, worktree };
  const shown = paths.length > 20 ? [...paths.slice(0, 20), `and ${paths.length - 20} more`] : paths;
  const next =
    input.action === "report"
      ? "then send the merge request again naming the new commit's SHA"
      : "then run approval-request --stop merge again at the new commit";
  return {
    ok: false,
    kind: "dirty",
    worktree,
    paths,
    message:
      `${head}the task worktree ${worktree} has ${paths.length} uncommitted path(s): ${shown.join(", ")}. ` +
      `docker-merge refuses a task worktree with uncommitted changes, the task's own files under .claude/maestro-tasks/ (review brief, notes, request files) included, so ${asked} would only cost another commit, test and approval round. ` +
      `Commit these files on ${branch} first (the user approves the commit), ${next}.${tail}`,
  };
}
