// Landing a done task so the user is needed only for real conflicts and approval (`192`).
//
// The project configures this in the hand-edited `landing` block of `.claude/maestro.json`; Maestro
// knows no tool's file layout of its own:
//
//   "landing": {
//     "auto_commit_paths": ["<glob>"],      // tracked changes `merge` may commit itself
//     "never_commit_paths": ["<glob>"],     // local changes never committed that never block landing
//     "lock_files": ["<path>"],             // `merge` waits while one of these exists
//     "lock_timeout_seconds": 90,
//     "regenerate": [{ "paths": ["<glob>"], "command": "<shell command>" }],
//     "worktree_teardown": "<shell command with {path}>" // `284`: run before a task worktree is removed
//   }
//
// Every path and glob is relative to the PROJECT directory. `merge` and `rebase` in
// `maestro-task-status.cjs` call this module; the steps between them (the user's approvals, the
// host-only merge) stay separate commands.
//
// The git runner, the clock, the sleep and the command runner are INJECTED (a core module may not
// import `child_process`); `fs`/`path` only, so it rides in the maestro-session bundle.

import fs from "node:fs";
import path from "node:path";
import { defaultBranch, isMaestroStatePath, originHeadUnsetMessage } from "./landing-guards.js";
import {
  addedUserFiles,
  changedUserFiles,
  putBack,
  removedUncheckedDirs,
  restoreUserFiles,
  snapshotUserFiles,
  workingCopy,
  type FileCopy,
  type UserFiles,
} from "./landing-user-files.js";
import type { GitRunner } from "./worktree-footprint.js";

export const DEFAULT_LOCK_TIMEOUT_SECONDS = 90;

export interface RegenerateRule {
  paths: string[];
  command: string;
}

export interface LandingSettings {
  autoCommitPaths: string[];
  /** Local changes here are never committed and never block landing; wins over `autoCommitPaths`. */
  neverCommitPaths: string[];
  lockFiles: string[];
  lockTimeoutSeconds: number;
  regenerate: RegenerateRule[];
  /** `284`: the command run before a task worktree is removed (`worktree-teardown.ts`); `null` for none. */
  worktreeTeardown: string | null;
}

// ── the configuration ───────────────────────────────────────────────────────

/** A project-relative path or glob in canonical form, or `null` (absolute, `..`, empty). */
function projectRelative(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const p = value
    .trim()
    .replace(/\\/g, "/")
    .replace(/^(\.\/)+/, "");
  if (!p || p.startsWith("/") || /^[A-Za-z]:\//.test(p)) return null;
  if (p.split("/").includes("..")) return null;
  return p;
}

function relativeList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.map(projectRelative).filter((p): p is string => p !== null))];
}

/** The one reader of the `landing` block. Tolerant: an unusable value is dropped, never an error. */
export function resolveLandingSettings(cfg: unknown): LandingSettings {
  const record = (v: unknown): Record<string, unknown> =>
    v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  const block = record(record(cfg).landing);
  const timeout = block.lock_timeout_seconds;
  return {
    autoCommitPaths: relativeList(block.auto_commit_paths),
    neverCommitPaths: relativeList(block.never_commit_paths),
    lockFiles: relativeList(block.lock_files),
    lockTimeoutSeconds:
      typeof timeout === "number" && Number.isFinite(timeout) && timeout >= 0 ? timeout : DEFAULT_LOCK_TIMEOUT_SECONDS,
    regenerate: (Array.isArray(block.regenerate) ? block.regenerate : []).flatMap((raw: unknown) => {
      const rule = record(raw);
      const paths = relativeList(rule.paths);
      const command = typeof rule.command === "string" ? rule.command.trim() : "";
      return paths.length && command ? [{ paths, command }] : [];
    }),
    worktreeTeardown: typeof block.worktree_teardown === "string" ? block.worktree_teardown.trim() || null : null,
  };
}

/** The `landing` settings of the project at `projectDir`; all empty when there is no readable config. */
export function readLandingSettings(projectDir: string): LandingSettings {
  let cfg: unknown = null;
  try {
    cfg = JSON.parse(fs.readFileSync(path.join(projectDir, ".claude", "maestro.json"), "utf8"));
  } catch {
    // no config: no landing settings
  }
  return resolveLandingSettings(cfg);
}

// ── path globs ──────────────────────────────────────────────────────────────

/**
 * A glob as a regular expression over a whole forward-slash path: `**` followed by `/` is any number
 * of directories (none included), a final or bare `**` anything, `*` and `?` stay inside one segment,
 * and a trailing `/` means everything below. Every other character is literal.
 */
export function globToRegExp(glob: string): RegExp {
  const g = glob.endsWith("/") ? `${glob}**` : glob;
  let out = "";
  for (let i = 0; i < g.length; i++) {
    const c = g[i] as string;
    if (c === "*" && g[i + 1] === "*") {
      while (g[i + 1] === "*") i++;
      if (g[i + 1] === "/") {
        out += "(?:[^/]*/)*";
        i++;
      } else out += ".*";
    } else if (c === "*") out += "[^/]*";
    else if (c === "?") out += "[^/]";
    else out += c.replace(/[.+^${}()|[\]\\]/, "\\$&");
  }
  return new RegExp(`^${out}$`);
}

export function matchesAnyGlob(rel: string, globs: readonly string[]): boolean {
  return globs.some((g) => globToRegExp(g).test(rel));
}

/** A repo path as a project path (`prefix` from `projectPrefixFor`), or `null` outside the project. */
function inProject(rel: string, prefix: string): string | null {
  if (!prefix) return rel;
  return rel.startsWith(prefix) ? rel.slice(prefix.length) : null;
}

/** Inside the project, matching `globs`, and neither Maestro's own state nor a configured lock file. */
function isConfigured(rel: string, prefix: string, settings: LandingSettings, globs: string[]): boolean {
  if (isMaestroStatePath(rel, prefix)) return false;
  const p = inProject(rel, prefix);
  return p !== null && !settings.lockFiles.includes(p) && matchesAnyGlob(p, globs);
}

/** Whether the repo path `rel` is one landing leaves as the user has it: never committed, never blocking. */
export function isNeverCommitPath(rel: string, prefix: string, settings: LandingSettings): boolean {
  return isConfigured(rel, prefix, settings, settings.neverCommitPaths);
}

/** Whether the repo path `rel` is one `merge` may commit itself (`never_commit_paths` wins). */
export function isAutoCommitPath(rel: string, prefix: string, settings: LandingSettings): boolean {
  return isConfigured(rel, prefix, settings, settings.autoCommitPaths) && !isNeverCommitPath(rel, prefix, settings);
}

// ── the lock wait ───────────────────────────────────────────────────────────

export interface LockWaitInput {
  /** Absolute lock file paths. */
  files: string[];
  timeoutSeconds: number;
  pollMs?: number;
  exists: (file: string) => boolean;
  /** Optional: the lock file's text, when it records its holder (`258`); absent or throwing means no holder is named. */
  read?: (file: string) => string | undefined;
  now: () => number;
  sleep: (ms: number) => void;
  log: (line: string) => void;
}

export type LockWaitResult = { ok: true; waited: boolean } | { ok: false; held: string[] };

/**
 * `258`: who holds a lock. code-graph's unattended skills update writes its lock as ONE JSON object:
 * `token` (string), `kind` (string), `concepts` (string array, empty = none named), `startedAt`
 * (ISO 8601) and `pid` (number). Returns `KIND, pid PID, started STARTEDAT, concepts: A, B` (no concepts
 * part when empty), or "" for anything else (an older lock is the bare token text, no file, malformed
 * JSON), so the caller's message stays as it was.
 */
export function lockHolder(text: string | undefined): string {
  if (!text) return "";
  let rec: unknown;
  try {
    rec = JSON.parse(text);
  } catch {
    return "";
  }
  if (!rec || typeof rec !== "object" || Array.isArray(rec)) return "";
  const { kind, concepts, startedAt, pid } = rec as Record<string, unknown>;
  if (typeof kind !== "string" || typeof startedAt !== "string" || typeof pid !== "number") return "";
  const named = Array.isArray(concepts) ? concepts.filter((c): c is string => typeof c === "string") : [];
  return `${kind}, pid ${pid}, started ${startedAt}${named.length ? `, concepts: ${named.join(", ")}` : ""}`;
}

/** Wait, at most `timeoutSeconds`, until none of the lock files exists, saying what is waited for. */
export function waitForLocks(input: LockWaitInput): LockWaitResult {
  const held = () => input.files.filter((f) => input.exists(f));
  let current = held();
  if (!current.length) return { ok: true, waited: false };
  const holders = () =>
    current
      .map((f) => {
        let text: string | undefined;
        try {
          text = input.read?.(f);
        } catch {
          text = undefined;
        }
        const who = lockHolder(text);
        return who ? `${f} held by ${who}` : "";
      })
      .filter(Boolean);
  const named = holders();
  input.log(
    `waiting up to ${input.timeoutSeconds}s for ${current.length} lock file(s) to be released: ${current.join(", ")}` +
      (named.length ? ` (${named.join(" | ")})` : "")
  );
  const deadline = input.now() + input.timeoutSeconds * 1000;
  while (current.length) {
    const left = deadline - input.now();
    if (left <= 0) return { ok: false, held: current };
    input.sleep(Math.min(input.pollMs ?? 1000, left));
    current = held();
  }
  input.log("the lock was released");
  return { ok: true, waited: true };
}

// ── the auto-commit ─────────────────────────────────────────────────────────

export const AUTO_COMMIT_SUBJECT = "chore: commit generated files left in the main checkout before a task merge";

export interface AutoCommit {
  sha: string;
  before: string;
  paths: string[];
  /** The `ls-files -s` entries of `paths` before the commit; a path with none was not in the index. */
  index: string[];
}

/** git's pathspecs for exactly these repo paths, whatever the cwd and whatever characters they hold. */
const literal = (paths: string[]) => paths.map((p) => `:(top,literal)${p}`);

const firstLine = (r: { out: string; err?: string }) =>
  (r.err || r.out || "git refused").trim().split("\n")[0] as string;

/**
 * Commit exactly `paths` (repo paths with tracked changes) as one separate commit. Pathspec-limited:
 * anything else staged stays staged and uncommitted.
 */
export function commitAutoPaths(
  git: GitRunner,
  top: string,
  paths: string[],
  subject: string = AUTO_COMMIT_SUBJECT
): { ok: true; commit: AutoCommit } | { ok: false; reason: string } {
  const before = git(top, ["rev-parse", "HEAD"]);
  if (!before.ok) return { ok: false, reason: firstLine(before) };
  const index = git(top, ["ls-files", "-s", "-z", "--full-name", "--", ...literal(paths)]);
  if (!index.ok) return { ok: false, reason: firstLine(index) };
  // `209`: a path with no index entry is untracked (bookkeeping); `commit -- <path>` needs it added first.
  const tracked = new Set(
    index.out
      .split("\0")
      .filter(Boolean)
      .map((line) => /\t([\s\S]+)$/.exec(line)?.[1])
  );
  const fresh = paths.filter((p) => !tracked.has(p) && fs.existsSync(path.join(top, p)));
  if (fresh.length) {
    const added = git(top, ["add", "--", ...literal(fresh)]);
    if (!added.ok) return { ok: false, reason: firstLine(added) };
  }
  const body = paths.map((p) => `- ${p}`).join("\n");
  const made = git(top, ["commit", "-m", subject, "-m", body, "--", ...literal(paths)]);
  if (!made.ok) {
    if (fresh.length) git(top, ["rm", "--cached", "-q", "--", ...literal(fresh)]);
    return { ok: false, reason: firstLine(made) };
  }
  const sha = git(top, ["rev-parse", "HEAD"]).out.trim();
  const entries = index.out.split("\0").filter(Boolean);
  return { ok: true, commit: { sha, before: before.out.trim(), paths, index: entries } };
}

export type LandingRecordCommit =
  | { kind: "none" }
  | { kind: "committed"; sha: string; subject: string; paths: string[] }
  | { kind: "refused"; reason: string; paths: string[] };

/** The subject of the commit that records a task's landing (`212`). */
export function landingRecordSubject(task: string): string {
  return `chore: record landing of ${task}`;
}

/**
 * `212`: commit the landing record, exactly `rels` (repo paths) and only those that have a change
 * (tracked and modified, or untracked and not ignored), as one separate bookkeeping commit. Pathspec-
 * limited like `commitAutoPaths`: anything else staged or dirty stays so, nothing is pushed. `none`
 * when no path changed; `refused` (never thrown) when git would not commit, naming the paths left.
 */
export function commitLandingRecord(git: GitRunner, top: string, rels: string[], subject: string): LandingRecordCommit {
  const changed = new Set<string>();
  const dirty = git(top, [
    "-c",
    "diff.relative=false",
    "diff",
    "--name-only",
    "--no-renames",
    "-z",
    "HEAD",
    "--",
    ...literal(rels),
  ]);
  const fresh = git(top, ["ls-files", "--others", "--exclude-standard", "--full-name", "-z", "--", ...literal(rels)]);
  for (const r of [dirty, fresh]) if (r.ok) for (const p of r.out.split("\0")) if (p !== "") changed.add(p);
  const paths = rels.filter((p) => changed.has(p));
  if (!paths.length) return { kind: "none" };
  const made = commitAutoPaths(git, top, paths, subject);
  if (!made.ok) return { kind: "refused", reason: made.reason, paths };
  return { kind: "committed", sha: made.commit.sha, subject, paths };
}

/** The one line that says what `commitLandingRecord` did (empty for `none`). */
export function landingRecordLine(result: LandingRecordCommit): string {
  if (result.kind === "committed")
    return `committed the landing record (${result.paths.join(", ")}) as ${result.sha.slice(0, 12)} ("${result.subject}"), not pushed`;
  if (result.kind === "refused")
    return `could not commit the landing record (${result.reason}); uncommitted: ${result.paths.join(", ")}`;
  return "";
}

/**
 * Take the auto-commit back after a merge that did not happen: its changes are uncommitted again and
 * the index entries of its paths are what they were (a staged new file stays staged). False when HEAD
 * has moved on or git refuses.
 */
export function undoAutoCommit(git: GitRunner, top: string, commit: AutoCommit): boolean {
  if (git(top, ["rev-parse", "HEAD"]).out.trim() !== commit.sha) return false;
  if (!git(top, ["reset", "--quiet", "--soft", commit.before, "--"]).ok) return false;
  const entries = new Map<string, string>();
  for (const line of commit.index) {
    const m = /^(\d+) ([0-9a-f]+) 0\t([\s\S]+)$/.exec(line);
    if (m) entries.set(m[3] as string, `${m[1]},${m[2]},${m[3]}`);
  }
  const kept = [...entries.values()].flatMap((info) => ["--cacheinfo", info]);
  const gone = commit.paths.filter((p) => !entries.has(p));
  const restored = !kept.length || git(top, ["update-index", "--add", ...kept]).ok;
  return (!gone.length || git(top, ["update-index", "--force-remove", "--", ...gone]).ok) && restored;
}

// ── setting never-commit paths aside ────────────────────────────────────────

export interface HeldPaths {
  paths: string[];
  /**
   * Where the copies are: each path's working copy below it, and below `<saved>.staged` a staged
   * version that differs from the working copy. A path the user had deleted has no file there.
   */
  saved: string;
  /** The paths with no working copy: the user had deleted them. */
  deleted: string[];
  /**
   * Put every path back as the user had it: the working copy, and a staged change in the index. The
   * saved copies are removed only when all of them went back. Returns the paths NOT put back.
   */
  restore: () => string[];
}

/** The paths of the checkout at `top` whose index entry differs from HEAD (repo paths). */
export function stagedPaths(git: GitRunner, top: string): string[] {
  return diffNames(git, top, ["--cached"]);
}

/**
 * Move the user's local state of `rels` (repo paths git needs out of its way) aside: save it below
 * `saved`, a directory that does not exist yet, then reset each path to HEAD. Pass only paths the git
 * operation cannot run over; a path not passed is never read or written. On a refusal nothing is
 * changed.
 */
export function setAsidePaths(
  git: GitRunner,
  top: string,
  rels: string[],
  saved: string
): { ok: true; held: HeldPaths } | { ok: false; reason: string } {
  if (!rels.length) return { ok: true, held: { paths: [], saved: "", deleted: [], restore: () => [] } };
  const staged = new Set(stagedPaths(git, top));
  const unstaged = new Set(diffNames(git, top));
  let copies: Array<FileCopy & { rel: string; entry: string | null }>;
  try {
    copies = rels.map((rel) => {
      const line = git(top, ["ls-files", "-s", "-z", "--full-name", "--", ...literal([rel])]).out.split("\0")[0];
      const m = /^(\d+) ([0-9a-f]+) 0\t/.exec(line ?? "");
      return { rel, ...workingCopy(path.join(top, rel)), entry: m ? `${m[1]},${m[2]},${rel}` : null };
    });
    fs.mkdirSync(saved, { recursive: true });
    for (const copy of copies) {
      if (copy.kind !== "absent") putBack(path.join(saved, copy.rel), copy);
      if (!copy.entry || !staged.has(copy.rel) || !unstaged.has(copy.rel)) continue;
      // git writes the index version itself: the injected runner is for text, not file content.
      const out = git(top, ["checkout-index", `--prefix=${saved}.staged/`, "--", copy.rel]);
      if (!out.ok) throw new Error(firstLine(out));
    }
  } catch (err) {
    return { ok: false, reason: `could not save the never-commit paths (${(err as Error).message})` };
  }
  const restore = () => {
    const left = copies.filter((copy) => {
      try {
        putBack(path.join(top, copy.rel), copy);
      } catch {
        return true;
      }
      if (!staged.has(copy.rel)) return false;
      const args = copy.entry ? ["--add", "--cacheinfo", copy.entry] : ["--force-remove", "--", copy.rel];
      return !git(top, ["update-index", ...args]).ok;
    });
    if (!left.length) for (const dir of [saved, `${saved}.staged`]) fs.rmSync(dir, { recursive: true, force: true });
    return left.map((copy) => copy.rel);
  };
  for (const copy of copies) {
    let done: { ok: boolean; out: string; err?: string };
    if (git(top, ["cat-file", "-e", `HEAD:${copy.rel}`]).ok)
      done = git(top, ["restore", "--source=HEAD", "--staged", "--worktree", "--", ...literal([copy.rel])]);
    else {
      done = git(top, ["update-index", "--force-remove", "--", copy.rel]);
      if (done.ok) fs.rmSync(path.join(top, copy.rel), { force: true });
    }
    if (!done.ok) {
      restore();
      return { ok: false, reason: `could not set ${copy.rel} aside (${firstLine(done)})` };
    }
  }
  const deleted = copies.filter((c) => c.kind === "absent").map((c) => c.rel);
  return { ok: true, held: { paths: rels, saved, deleted, restore } };
}

// ── regenerating conflicted generated files ─────────────────────────────────

/** Paths in the work tree of `top` matching `diff` filter args, as repo paths. */
function diffNames(git: GitRunner, top: string, extra: string[] = []): string[] {
  const r = git(top, ["-c", "diff.relative=false", "diff", "--name-only", "--no-renames", "-z", ...extra]);
  return r.ok ? [...new Set(r.out.split("\0").filter(Boolean))] : [];
}

/** The unmerged paths of the checkout at `top` (repo paths). */
export function conflictedPaths(git: GitRunner, top: string): string[] {
  return diffNames(git, top, ["--diff-filter=U"]);
}

const CONFLICT_MARKER = /^(?:<{7}|>{7})(?: |\r?$)/m;

export interface RegenerateInput {
  git: GitRunner;
  /** The git top level of the checkout holding the conflict (a worktree or the main checkout). */
  top: string;
  /** The project's path below the top level (`""` at the top). */
  prefix: string;
  settings: LandingSettings;
  /** The unmerged repo paths. */
  conflicts: string[];
  run: (command: string, cwd: string) => { ok: boolean; detail?: string };
  log: (line: string) => void;
}

export type RegenerateResult =
  | {
      ok: true;
      staged: string[];
      /** The untracked and ignored files as they were before the commands ran. */
      userFiles: UserFiles;
      /** Those the commands changed or deleted, left as the commands left them. */
      overwritten: string[];
    }
  | {
      ok: false;
      reason: string;
      files: string[];
      /** Every tracked file the commands changed besides the conflicts, left unstaged. */
      touched: string[];
      /** The untracked and ignored files that appeared while the commands ran. */
      created: string[];
      /** Whether any command ran. */
      ran: boolean;
      /** Untracked and ignored files the commands changed or deleted: put back, and not. */
      restored: string[];
      unrestored: string[];
      /** The files as they were before the commands ran, to save a copy of an unrestored one from. */
      userFiles: UserFiles | null;
      /** What was not looked at, so a change there is neither seen nor undone. */
      unchecked: string[];
    };

/**
 * Resolve a stopped merge or rebase whose conflicts are ALL on configured generated paths: run each
 * covering command, check it rebuilt every conflicted file, and stage the results, new files on
 * configured paths included. Nothing is staged unless all of that holds. A conflict on any other path
 * runs nothing.
 */
export function regenerateConflicts(input: RegenerateInput): RegenerateResult {
  const { git, top, prefix, settings, conflicts } = input;
  const snapshot = () => snapshotUserFiles(git, top, prefix, settings.lockFiles);
  // Set just before the first command runs.
  let userFiles: UserFiles | null = null;
  let changedSince: () => string[] = () => [];
  const held = (rel: string) => isNeverCommitPath(rel, prefix, settings);
  // A never-commit file the commands rewrote although it was clean until then: never staged.
  const resetHeld = () => {
    const rewritten = changedSince().filter(held);
    if (rewritten.length) git(top, ["restore", "--worktree", "--", ...literal(rewritten)]);
  };
  // The never-commit files that held the user's change before the commands ran.
  let edited: string[] = [];
  const fail = (reason: string, files: string[]) => {
    const failed = { ok: false as const, reason, files };
    if (!userFiles)
      return {
        ...failed,
        touched: [],
        created: [],
        ran: false,
        restored: [],
        unrestored: [],
        unchecked: [],
        userFiles,
      };
    resetHeld();
    const after = snapshot();
    const mine = userFiles;
    const touched = changedSince().filter((rel) => !mine.files.has(rel));
    const created = addedUserFiles(mine, after);
    // The user's own files go back at once, in a merge and a rebase alike.
    const back = restoreUserFiles(git, top, mine, changedUserFiles(top, mine));
    return {
      ...failed,
      touched,
      created,
      ran: true,
      // A never-commit file back as it was needs no report: it is as the user left it.
      restored: back.restored.filter((rel) => !edited.includes(rel)),
      unrestored: back.failed,
      userFiles: mine,
      unchecked: [...new Set([...mine.unchecked, ...after.unchecked])],
    };
  };
  const ruleFor = (rel: string) => {
    const p = inProject(rel, prefix);
    return p === null ? undefined : settings.regenerate.find((r) => matchesAnyGlob(p, r.paths));
  };
  if (!conflicts.length) return fail("there is no conflicted file to regenerate", []);
  const uncovered = conflicts.filter((rel) => !ruleFor(rel));
  if (uncovered.length) return fail("conflicts on paths no regenerate command covers", uncovered);

  // A modify/delete conflict has no markers: a command that left it alone would silently keep a side.
  const stages = new Map<string, Set<string>>();
  for (const line of git(top, ["ls-files", "-u", "-z", "--full-name", "--", ...literal(conflicts)]).out.split("\0")) {
    const m = /^\d+ [0-9a-f]+ ([123])\t([\s\S]+)$/.exec(line);
    if (m) stages.set(m[2] as string, (stages.get(m[2] as string) ?? new Set()).add(m[1] as string));
  }
  const oneSided = conflicts.filter((rel) => !(stages.get(rel)?.has("2") && stages.get(rel)?.has("3")));
  if (oneSided.length) return fail("one side deleted the file, so what to keep is a decision", oneSided);

  const before = new Set(diffNames(git, top));
  const mine = snapshot();
  userFiles = mine;
  // A never-commit file that already holds the user's change goes back like an untracked file.
  edited = [...before].filter((rel) => held(rel) && !conflicts.includes(rel));
  for (const rel of edited)
    mine.files.set(rel, { ...workingCopy(path.join(top, rel)), ignored: false, partial: false });
  const cwd = path.join(top, prefix);
  changedSince = () =>
    diffNames(git, top).filter(
      (rel) => !before.has(rel) && !conflicts.includes(rel) && !isMaestroStatePath(rel, prefix)
    );
  for (const command of new Set(conflicts.map((rel) => (ruleFor(rel) as RegenerateRule).command))) {
    input.log(`regenerating conflicted generated file(s) with \`${command}\` in ${cwd}`);
    const r = input.run(command, cwd);
    if (!r.ok)
      return fail(`the regenerate command \`${command}\` failed${r.detail ? ` (${r.detail})` : ""}`, conflicts);
  }
  resetHeld();
  const extra = changedSince();
  const unbuilt = conflicts.filter((rel) => {
    try {
      return CONFLICT_MARKER.test(fs.readFileSync(path.join(top, rel), "utf8"));
    } catch {
      return true;
    }
  });
  if (unbuilt.length) return fail("the regenerate command did not rebuild these files", unbuilt);
  const outside = extra.filter((rel) => !ruleFor(rel));
  if (outside.length)
    return fail("the regenerate command also changed tracked files outside the configured paths", outside);
  const after = snapshot();
  const created = addedUserFiles(mine, after).filter((rel) => !after.files.get(rel)?.ignored);
  const built = created.filter((rel) => ruleFor(rel) && !held(rel));
  const staged = [...conflicts, ...extra, ...built];
  const add = git(top, ["add", "-A", "--", ...literal(staged)]);
  if (!add.ok) return fail(`could not stage the regenerated files (${firstLine(add)})`, conflicts);
  const stray = created.filter((rel) => !built.includes(rel));
  if (stray.length) input.log(`the regenerate command also created file(s), left untracked: ${stray.join(", ")}`);
  // A never-commit file git does not track is the user's too: it goes back like a tracked one.
  const changed = changedUserFiles(top, mine);
  const back = restoreUserFiles(git, top, mine, changed.filter(held));
  const overwritten = [...changed.filter((rel) => !held(rel)), ...back.failed];
  return { ok: true, staged, userFiles: mine, overwritten };
}

/**
 * Put back what a failed regeneration changed in a MERGE, before `merge --abort` (which refuses over
 * a rewritten file): every tracked file the commands changed returns to its index copy. Of the files
 * they created, those on configured generated paths, or on a path HEAD holds, are removed; any other
 * is left, since deleting an untracked file cannot be undone.
 */
export function undoRegeneration(
  git: GitRunner,
  top: string,
  prefix: string,
  settings: LandingSettings,
  failed: { touched: string[]; created: string[] }
): void {
  const globs = settings.regenerate.flatMap((r) => r.paths);
  for (const rel of failed.created) {
    const p = inProject(rel, prefix);
    if ((p !== null && matchesAnyGlob(p, globs)) || git(top, ["cat-file", "-e", `HEAD:${rel}`]).ok)
      fs.rmSync(path.join(top, rel), { force: true });
  }
  if (failed.touched.length) git(top, ["restore", "--worktree", "--", ...literal(failed.touched)]);
}

// ── whether a merge that failed left the checkout as it was ─────────────────

export interface CheckoutSnapshot {
  head: string;
  midMerge: boolean;
  /** Tracked paths that differ from HEAD, each with its index entry and working copy. */
  changed: Map<string, string>;
  userFiles: UserFiles;
}

/** The state of the checkout at `top` that a failed merge must leave as it found it. */
export function snapshotCheckout(
  git: GitRunner,
  top: string,
  prefix: string,
  settings: LandingSettings
): CheckoutSnapshot {
  const state = (rel: string) => {
    const entry = git(top, ["ls-files", "-s", "--full-name", "--", ...literal([rel])]).out;
    try {
      return `${entry}\n${JSON.stringify(workingCopy(path.join(top, rel)))}`;
    } catch {
      return entry;
    }
  };
  // `314`: the closing `--` keeps a tracked file named HEAD from making the revision ambiguous.
  const changed = diffNames(git, top, ["HEAD", "--"]).filter((rel) => !isMaestroStatePath(rel, prefix));
  return {
    head: git(top, ["rev-parse", "HEAD"]).out.trim(),
    midMerge: git(top, ["rev-parse", "-q", "--verify", "MERGE_HEAD"]).ok,
    changed: new Map(changed.map((rel) => [rel, state(rel)])),
    userFiles: snapshotUserFiles(git, top, prefix, settings.lockFiles),
  };
}

/**
 * How the checkout at `top` differs between `before` and `after`, one line each; empty when everything
 * that was looked at is as it was (`userFiles.unchecked` names what was not).
 */
export function checkoutDifferences(top: string, before: CheckoutSnapshot, after: CheckoutSnapshot): string[] {
  const was = before.userFiles;
  const now = after.userFiles;
  const kind = (files: UserFiles, rel: string) => (files.files.get(rel)?.ignored ? "ignored" : "untracked");
  return [
    ...(after.midMerge ? ["a merge is still in progress"] : []),
    ...(after.head !== before.head ? [`HEAD moved from ${before.head} to ${after.head}`] : []),
    ...[...after.changed.keys()].filter((p) => !before.changed.has(p)).map((p) => `newly changed: ${p}`),
    ...[...before.changed.keys()].filter((p) => !after.changed.has(p)).map((p) => `no longer changed: ${p}`),
    ...[...before.changed]
      .filter(([p, state]) => after.changed.has(p) && after.changed.get(p) !== state)
      .map(([p]) => `content differs: ${p}`),
    ...changedUserFiles(top, was).map(
      (p) => `${kind(was, p)} file ${fs.existsSync(path.join(top, p)) ? "changed" : "gone"}: ${p}`
    ),
    ...addedUserFiles(was, now).map((p) => `new ${kind(now, p)} file: ${p}`),
    ...removedUncheckedDirs(top, was).map((p) => `directory gone, its contents were not copied: ${p}`),
    ...now.unchecked.filter((p) => !was.unchecked.includes(p)).map((p) => `new content that was not checked: ${p}`),
  ];
}

// ── what landed (`mark-merged`, `land-result`) ──────────────────────────────

/** The full sha `rev` names, or `null` when it is not a commit here. */
export function resolveCommit(git: GitRunner, root: string, rev: string): string | null {
  const r = git(root, ["rev-parse", "--verify", "--quiet", `${rev}^{commit}`]);
  return r.ok && r.out.trim() ? r.out.trim() : null;
}

/** A commit id as the CLI accepts it: 7 to 40 hex characters, never a ref name. */
export function isCommitId(value: string): boolean {
  return /^[0-9a-fA-F]{7,40}$/.test(value);
}

/** A pull request address as the CLI accepts it: one http(s) URL with no whitespace. */
export function isPullRequestUrl(value: string): boolean {
  return /^https?:\/\/[^\s/]+\S*$/.test(value);
}

export type ReachVerdict = { ok: true; sha: string; defaultBranch: string } | { ok: false; message: string };

/** Whether commit `rev` is reachable from the LOCAL default branch (the user has pulled it). */
export function reachableFromDefault(git: GitRunner, root: string, rev: string): ReachVerdict {
  const def = defaultBranch(git, root);
  if (!def) return { ok: false, message: originHeadUnsetMessage(root) };
  const sha = resolveCommit(git, root, rev);
  if (!sha) return { ok: false, message: `commit ${rev} is not in this repository (pull ${def} first)` };
  if (!resolveCommit(git, root, `refs/heads/${def}`))
    return { ok: false, message: `there is no local ${def} branch in ${root}` };
  if (!git(root, ["merge-base", "--is-ancestor", sha, `refs/heads/${def}`]).ok)
    return { ok: false, message: `commit ${sha.slice(0, 12)} is not on the local ${def} branch (pull ${def} first)` };
  return { ok: true, sha, defaultBranch: def };
}
