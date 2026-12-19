// What a merge may trust (`288`): the pure rules behind a Docker worker's merge, which runs on the
// host and executes no project command.
//
// 1. WHO ran the task. A container can edit every file it can write (the epic's state.json, status.json,
//    the test record), so the runtime written there is the worker's own claim and decides nothing in
//    its favour. The trusted source is a launch record the HOST launcher writes under the user's home
//    (`~/.config/maestro/launches/`), a place no container mounts. A record that says docker is the Docker
//    path whatever the worker-writable files say; with no record, the epic's worker record saying docker
//    is the Docker path too (a worker launched before the record existed); with neither, the merge is
//    today's host merge. A record that exists but cannot be read refuses, never "no record".
// 2. WHAT the worker proved: `TestRecord`, the worker's own claim. A false one can put broken code on
//    the default branch; it cannot make the host run anything, because the merge runs only git.
// 3. WHEN the user must answer: a branch that changes something host sessions run (`classifyHostRun`).
// 4. WHERE a failed suite goes (`decideFailure`).
//
// `fs`/`path` only, so the plugin bundle carries no `node:sqlite`.

import fs from "node:fs";
import path from "node:path";
import { taskStem } from "./runtime-helpers.js";

export type MergeRuntime = "host" | "docker";

// ------------------------------------------------------------------ the host launch record

/** Overrides the launch-record folder (tests). */
export const LAUNCHES_DIR_ENV = "MAESTRO_LAUNCHES_DIR";
/** Relative to the host user's home; never mounted into a worker container. */
export const LAUNCHES_REL = path.join(".config", "maestro", "launches");

/**
 * `327`: what fixes an unreadable launch record when the reader is a sandboxed session. An install or update
 * since `327` lists the launches folder in `sandbox.filesystem.allowRead` (read only); a project not updated
 * since does not, and the sandbox then hides the record.
 */
export const UNREADABLE_LAUNCH_FIX =
  "In a sandboxed session this usually means the project's sandbox does not list the launches folder in its allowed reads yet: the user runs /maestro-update (it adds ~/.config/maestro/launches to sandbox.filesystem.allowRead in .claude/settings.local.json, read only), then the command is run again";

export function launchesDir(home: string, env: Record<string, string | undefined> = process.env): string {
  const override = env[LAUNCHES_DIR_ENV]?.trim();
  return override ? override : path.join(home, LAUNCHES_REL);
}

export function launchRecordFile(root: string, project: string, task: string): string {
  return path.join(root, project, `${taskStem(task)}.json`);
}

/**
 * `292`: where a Docker worker's claude was started. `task-worktree`: in the task's own worktree (cwd and
 * `CLAUDE_PROJECT_DIR`). `repo-root`: in the main checkout, the layout before `292`. The record carries it so
 * `run --resume` keeps the layout a conversation began in: the container's transcript folder and the herdr
 * state file are keyed on that directory. A record with no `launch_dir` is a worker from before `292`.
 */
export type LaunchDir = "task-worktree" | "repo-root";

function isLaunchDir(v: unknown): v is LaunchDir {
  return v === "task-worktree" || v === "repo-root";
}

/**
 * The host launcher's record that `task` was started in `runtime`. The first write wins for the runtime and
 * nothing overwrites it, so a later launch of the same task cannot turn a Docker record into `host`.
 * `292`: `launchDir` (given by a FRESH launch only) is the one field a later write may set, so a worker
 * relaunched fresh after an old record records the layout it now runs in.
 */
export function writeLaunchRecord(
  root: string,
  project: string,
  task: string,
  runtime: MergeRuntime,
  launchDir?: LaunchDir
): { written: boolean; file: string } {
  const file = launchRecordFile(root, project, task);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const record = {
    version: 1,
    task: path.basename(task),
    runtime,
    ...(launchDir ? { launch_dir: launchDir } : {}),
    at: new Date().toISOString(),
  };
  try {
    fs.writeFileSync(file, `${JSON.stringify(record, null, 2)}\n`, { flag: "wx" });
    return { written: true, file };
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "EEXIST") throw err;
    if (launchDir) {
      try {
        const existing = JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, unknown>;
        if (existing && typeof existing === "object" && existing.launch_dir !== launchDir)
          fs.writeFileSync(file, `${JSON.stringify({ ...existing, launch_dir: launchDir }, null, 2)}\n`);
      } catch {
        // An unreadable record stays as it is: the merge reports it, and a resume treats it as the old layout.
      }
    }
    return { written: false, file };
  }
}

export type LaunchRead =
  { kind: "none" } | { kind: "record"; runtime: MergeRuntime; launchDir?: LaunchDir } | { kind: "unreadable" };

export function readLaunchRecord(root: string, project: string, task: string): LaunchRead {
  const file = launchRecordFile(root, project, task);
  let text: string;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === "ENOENT" ? { kind: "none" } : { kind: "unreadable" };
  }
  try {
    const v = JSON.parse(text) as { runtime?: unknown; launch_dir?: unknown };
    return v.runtime === "docker" || v.runtime === "host"
      ? { kind: "record", runtime: v.runtime, ...(isLaunchDir(v.launch_dir) ? { launchDir: v.launch_dir } : {}) }
      : { kind: "unreadable" };
  } catch {
    return { kind: "unreadable" };
  }
}

export interface RuntimeEvidence {
  /** The host launch record (the only evidence a worker cannot write). */
  launch: LaunchRead;
  /** The runtime the epic's worker record claims (worker-writable): its absence is not `host`. */
  recordedRuntime: string | null | undefined;
}

/**
 * Which merge path a task takes (`288`, manager direction round 1). Only a Docker worker's task takes the
 * git-only path, and a MISSING launch record never makes a host task one:
 * - a launch record that exists but cannot be read: `unreadable`, the merge refuses and says why;
 * - a launch record that says docker: Docker, whatever the files a worker can write say;
 * - no launch record, but the epic's worker record says docker (a worker launched before the record existed): Docker;
 * - otherwise (a host launch record, or nothing says docker, a task in no epic included): today's host merge.
 * The one remaining gap: a worker launched before the record existed that also forges its epic worker record.
 */
export function resolveMergeRuntime(e: RuntimeEvidence): { runtime: MergeRuntime | "unreadable"; why: string } {
  if (e.launch.kind === "unreadable")
    return {
      runtime: "unreadable",
      why: "the host launch record (or its folder, ~/.config/maestro/launches) exists but could not be read, so the merge cannot tell a Docker worker's task from a host one",
    };
  if (e.launch.kind === "record")
    return { runtime: e.launch.runtime, why: `the host launch record says ${e.launch.runtime}` };
  if (e.recordedRuntime === "docker")
    return { runtime: "docker", why: "no host launch record, and the epic records the worker as a Docker worker" };
  return { runtime: "host", why: "no launch record and no Docker worker is recorded for the task" };
}

// ----------------------------------------------------------------------- the test record

export interface TestRecord {
  /** The task branch's tip the suite ran on. */
  commit: string;
  /** The default-branch commit the branch contained then (the SHA the manager handed over). */
  base: string;
  result: "green" | "red";
  at: string;
}

/** `value` as a test record, or null for anything else (a hand edit, a missing field). */
export function parseTestRecord(value: unknown): TestRecord | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const v = value as Record<string, unknown>;
  const sha = (x: unknown): x is string => typeof x === "string" && /^[0-9a-f]{7,64}$/i.test(x);
  if (!sha(v.commit) || !sha(v.base)) return null;
  if (v.result !== "green" && v.result !== "red") return null;
  return { commit: v.commit, base: v.base, result: v.result, at: typeof v.at === "string" ? v.at : "" };
}

/**
 * `298`: whether a HOST worker's merge may skip its own full verification. Only when the worker recorded a
 * green run (`tested`) and the merged code differs from that run's commit in nothing but bookkeeping.
 * `differing` is what differs outside it, or null when git could not tell; any doubt runs the suite.
 * The record is the worker's claim: a false one skips a test run and can never make the host run anything.
 */
export function planHostVerify(
  record: TestRecord | null,
  differing: readonly string[] | null
): { skip: true; line: string } | { skip: false; why: string } {
  if (!record) return { skip: false, why: "the task has no recorded full verification" };
  const at = record.commit.slice(0, 12);
  if (record.result !== "green") return { skip: false, why: `the recorded full verification on ${at} is red` };
  if (!differing) return { skip: false, why: `git could not compare the merged code with the recorded commit ${at}` };
  if (differing.length)
    return {
      skip: false,
      why: `the merged code differs from the recorded commit ${at} (${differing.slice(0, 3).join(", ")}${differing.length > 3 ? ", ..." : ""})`,
    };
  return {
    skip: true,
    line: `VERIFY SKIPPED: the merged code is identical to commit ${record.commit}, where the worker recorded the full verification green (bookkeeping ignored)`,
  };
}

// ----------------------------------------------------------------------- bookkeeping moves

/**
 * What a default branch may move without voiding a test record. One of three bookkeeping lists, kept apart
 * on purpose (`364`): `landing-guards.ts`'s `BOOKKEEPING_DIRS` / `isBookkeepingPath` is what a merge
 * commits for the user (no task files, so narrower), and `epic-boundary.ts`'s `BOOKKEEPING` drops paths from
 * an epic's changed files (any `.claude/maestro-tasks/` file at any depth, so wider). This one accepts a
 * task file only directly in `.claude/maestro-tasks/`, never in a subfolder, and anchors at the project
 * prefix. The wider list would let a test record survive a change it never ran against; the narrower one
 * would void a record for the tracker's own moves.
 */
const BOOKKEEPING = [
  /^\.claude\/maestro-tasks\/status\.json$/,
  /^\.claude\/maestro-tasks\/[^/]+\.md$/,
  /^\.claude\/maestro-tasks\/[^/]+\.review(?:-\d+)?\.md$/,
  /^\.claude\/epics\//,
  /^\.claude\/managed-tasks\//,
  /^scribe-output\//,
];

function inProject(rel: string, prefix: string): string | null {
  const p = rel.replace(/\\/g, "/").replace(/^\.\//, "");
  const pre = prefix.replace(/\\/g, "/").replace(/^\.\//, "").replace(/\/*$/, "");
  if (!pre) return p;
  return p.startsWith(`${pre}/`) ? p.slice(pre.length + 1) : null;
}

/** Maestro's own bookkeeping: the paths a default branch may move in without voiding a test record. */
export function isBookkeepingMove(rel: string, prefix = ""): boolean {
  const p = inProject(rel, prefix);
  return p !== null && BOOKKEEPING.some((re) => re.test(p));
}

const STAMP_LINE = /^\s*(version|last-update|sha)\s*:/;

function withoutStamps(text: string): string {
  const lines = text.split("\n");
  if (lines[0]?.trim() !== "---") return text;
  const end = lines.indexOf("---", 1);
  if (end < 0) return text;
  return [...lines.slice(0, end).filter((l) => !STAMP_LINE.test(l)), ...lines.slice(end)].join("\n");
}

/** A skill file whose only change is its frontmatter's version and sha stamps. */
export function isStampOnlyChange(before: string, after: string): boolean {
  return before !== after && withoutStamps(before) === withoutStamps(after);
}

/**
 * The paths of `moved` that are NOT Maestro's bookkeeping. `stampOnly(rel)` answers for a skill file
 * (`.claude/skills/**`) whether its change is stamp-only; it is asked only for those.
 */
export function movedOutsideBookkeeping(
  moved: readonly string[],
  stampOnly: (rel: string) => boolean,
  prefix = ""
): string[] {
  return moved.filter((rel) => {
    if (isBookkeepingMove(rel, prefix)) return false;
    const p = inProject(rel, prefix);
    return !(p !== null && /^\.claude\/skills\/.+\.md$/.test(p) && stampOnly(rel));
  });
}

// ------------------------------------------------------------------ files that run in host sessions

const HOST_RUN: readonly RegExp[] = [
  /^\.claude\/settings[^/]*\.json$/,
  /^\.claude\/scripts\//,
  /^\.claude\/hooks\//,
  /^\.claude\/skills\//,
  /^\.claude\/agents\//,
  /^\.claude\/rules\//,
  /^\.claude\/maestro\.json$/,
  /^\.mcp\.json$/,
  /^CLAUDE\.md$/,
  // a tracked git hooks folder (the common names; `gitHooksDirs` adds the project's own `core.hooksPath`)
  /^\.githooks\//,
  /^\.husky\//,
  // plugin source a host session loads straight from the checkout
  /^plugins\//,
];

export interface HostRunOptions {
  /** The path prefix of the project below the git top level ("" when it is the top). */
  prefix?: string;
  /** Tracked folders git runs hooks from (`core.hooksPath` inside the repository). */
  gitHooksDirs?: readonly string[];
}

/**
 * The paths among `paths` that run in a host session: settings, scripts, hooks, skills, agents,
 * rules, `maestro.json`, `.mcp.json`, `CLAUDE.md`, a tracked git hooks folder, plugin source, and
 * `registeredHookFiles` (the files the registered hook commands run, project-relative).
 */
export function classifyHostRun(
  paths: readonly string[],
  registeredHookFiles: readonly string[] = [],
  options: HostRunOptions = {}
): string[] {
  const prefix = options.prefix ?? "";
  const hookFiles = new Set(registeredHookFiles.map((f) => f.replace(/\\/g, "/").replace(/^\.\//, "")));
  const dirs = (options.gitHooksDirs ?? []).map((d) => d.replace(/\\/g, "/").replace(/^\.\//, "").replace(/\/*$/, "/"));
  return paths.filter((rel) => {
    const p = inProject(rel, prefix);
    if (p === null) return false;
    return HOST_RUN.some((re) => re.test(p)) || hookFiles.has(p) || dirs.some((d) => p.startsWith(d));
  });
}

const SCRIPT_REF =
  /(?:^|[\s"'=(])((?:\$CLAUDE_PROJECT_DIR\/|\.\/)?[\w@./-]+\.(?:cjs|mjs|js|ts|sh|py|rb))(?=$|[\s"')])/g;

/**
 * The project files the hook commands of settings texts name (`node .claude/scripts/x.cjs`, a script
 * under `$CLAUDE_PROJECT_DIR`), project-relative. Reads the `hooks` block only; unreadable text names none.
 */
export function hookFilesFromSettings(settingsTexts: readonly string[]): string[] {
  const out = new Set<string>();
  const walk = (v: unknown): void => {
    if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") {
      const o = v as Record<string, unknown>;
      if (typeof o.command === "string")
        for (const m of o.command.matchAll(SCRIPT_REF)) {
          const f = (m[1] as string).replace(/^\$CLAUDE_PROJECT_DIR\//, "").replace(/^\.\//, "");
          if (!f.startsWith("/") && !f.startsWith("..")) out.add(f);
        }
      Object.values(o).forEach(walk);
    }
  };
  for (const text of settingsTexts) {
    try {
      const j = JSON.parse(text) as { hooks?: unknown };
      walk(j.hooks);
    } catch {
      // unreadable settings name no hook file
    }
  }
  return [...out].sort();
}

// ---------------------------------------------------------------------------- the trust plan

export type TrustPlan =
  | { kind: "host" }
  | { kind: "git-only" }
  | { kind: "refuse"; reason: string; next: string }
  | { kind: "needs-user"; paths: string[]; next: string };

export interface TrustInput {
  runtime: MergeRuntime;
  record: TestRecord | null;
  /** The task branch's tip now. */
  branchTip: string;
  /**
   * What the default branch changed since `record.base`, outside Maestro's bookkeeping; null when
   * `record.base` is not an ancestor of the default branch (or git could not say).
   */
  movedOutside: string[] | null;
  /** The host-run paths the branch changes relative to the default branch, computed from git. */
  hostRunPaths: string[];
  /** The user's recorded, signed answer for the merge of `branchTip` is an approval. */
  userApproved: boolean;
  /** What the worker does next in a refusal (the command names are the caller's). */
  steps: { test: string; askUser: string };
}

const same = (a: string, b: string): boolean => a !== "" && b !== "" && (a.startsWith(b) || b.startsWith(a));

/**
 * What `merge` does for this task. A host worker's merge is unchanged. A Docker worker's merge runs
 * only git, and only when the record is green, for this exact commit, and the default branch moved
 * only in bookkeeping since; anything else refuses and says what to do next.
 */
export function planTrust(input: TrustInput): TrustPlan {
  if (input.runtime === "host") return { kind: "host" };
  const { record, steps } = input;
  if (!record) return { kind: "refuse", reason: "no test record is on file for this task", next: steps.test };
  if (record.result !== "green")
    return { kind: "refuse", reason: "the worker's recorded test run was red", next: steps.test };
  if (!same(record.commit, input.branchTip))
    return {
      kind: "refuse",
      reason: `the test record is for commit ${record.commit.slice(0, 12)}, the branch is at ${input.branchTip.slice(0, 12)}`,
      next: steps.test,
    };
  if (input.movedOutside === null)
    return {
      kind: "refuse",
      reason: `the tested default-branch commit ${record.base.slice(0, 12)} is not an ancestor of the default branch`,
      next: steps.test,
    };
  if (input.movedOutside.length)
    return {
      kind: "refuse",
      reason: `the default branch changed since the tested commit ${record.base.slice(0, 12)} outside Maestro's bookkeeping: ${input.movedOutside.slice(0, 5).join(", ")}${input.movedOutside.length > 5 ? ", ..." : ""}`,
      next: steps.test,
    };
  if (input.hostRunPaths.length && !input.userApproved)
    return { kind: "needs-user", paths: input.hostRunPaths, next: steps.askUser };
  return { kind: "git-only" };
}

// ------------------------------------------------------------------------- failure routing

export type FailureKind =
  /** the worker's change broke a test */
  | "worker-broke"
  /** timing or network: looks temporary */
  | "temporary"
  /** the suite already fails on the default branch */
  | "preexisting"
  /** the fix would weaken or delete a test, or change scope */
  | "weakens"
  | "security"
  | "push";

export const FAILURE_KINDS: readonly FailureKind[] = [
  "worker-broke",
  "temporary",
  "preexisting",
  "weakens",
  "security",
  "push",
];

export type FailureRoute = "worker" | "rerun" | "user";

export interface FailureDecision {
  route: FailureRoute;
  text: string;
}

export function isFailureKind(v: unknown): v is FailureKind {
  return typeof v === "string" && (FAILURE_KINDS as readonly string[]).includes(v);
}

/**
 * Where a red suite goes. `attempts` counts the red suites already recorded for the task, per TASK and
 * not per commit (a fix is a new commit). The first worker-caused failure goes back to the worker, the
 * first temporary one is rerun; a second red suite, a failure already on the default branch, a fix that
 * weakens a test or changes scope, a security finding and any push go to the user. This only routes: a
 * merge with a red suite is never approved, whatever the count says.
 */
export function decideFailure(kind: FailureKind, attempts: number): FailureDecision {
  if (kind === "preexisting")
    return {
      route: "user",
      text: "the suite already fails on the default branch: ask the user, with a proposed ticket for it",
    };
  if (kind === "weakens")
    return { route: "user", text: "the fix would weaken or delete a test or change scope: ask the user" };
  if (kind === "security") return { route: "user", text: "a security finding: ask the user" };
  if (kind === "push") return { route: "user", text: "a push: ask the user" };
  if (attempts >= 1)
    return {
      route: "user",
      text: `the suite is still red after the one ${kind === "temporary" ? "rerun" : "fix attempt"} (red suite number ${attempts + 1} on this task): ask the user`,
    };
  return kind === "temporary"
    ? { route: "rerun", text: "this looks temporary: rerun the suite once" }
    : { route: "worker", text: "the worker's change broke a test: send it back to the worker for one fix attempt" };
}
