// `284`: the project's own command that tears down what a task worktree created outside git (a compose
// database and its volume, networks, caches) before Maestro removes the worktree: `landing.worktree_teardown`.
//
// Both removal paths call `tearDownWorktree`: `cleanUpTaskCheckout` in `maestro-task-status.cjs` (`merge`,
// freeform worktrees, `mark-merged`) and `removeTaskCheckout` in `maestro-epic.cjs` (`finish-worker`). The
// order is: clean check, teardown, ignored-file deletion, `git worktree remove`.
//
// Trust. The command runs on the host, possibly in a merge nobody is watching, so it is never read from a
// task branch: `trustedTeardownCommand` reads the committed config of the ref it is given (the default branch as
// it was BEFORE the merge for `merge`, the local default branch for the later commands). The command still runs in
// the main checkout AFTER the merge, where a file it calls may be the merged branch's, or the worktree's
// own: `teardownRunFiles` (`teardown-run-files.ts`) names those, and a Docker worker's merge then needs the user's answer like any other host-run file (`288`).
//
// The git runner and the spawn are INJECTED (a core module may not import `child_process`).

import path from "node:path";
import { defaultBranch } from "./landing-guards.js";
import { readLandingSettings, resolveLandingSettings } from "./landing.js";
import { shellQuoteIfNeeded } from "./runtime-helpers.js";
import type { GitRunner } from "./worktree-footprint.js";

// ── the runner for the project's `landing` commands ─────────────────────────

export const PROJECT_COMMAND_TIMEOUT_MINUTES = 10;

/** The part of `child_process.spawnSync` used here. */
export type SpawnShell = (
  command: string,
  options: {
    cwd: string;
    shell: true;
    encoding: "utf8";
    stdio: ["ignore", "pipe", "pipe"];
    maxBuffer: number;
    timeout: number;
    env?: Record<string, string | undefined>;
  }
) => {
  status: number | null;
  signal?: string | null;
  stdout?: string | null;
  stderr?: string | null;
  error?: (Error & { code?: string }) | undefined;
};

export type ProjectCommandResult =
  | { ok: true }
  /** `detail` is how it ended with the LAST output line; `how` and `firstLine` are its parts for a teardown. */
  | { ok: false; detail: string; how: string; firstLine: string };

/**
 * Run a `landing` command of the project (`regenerate`, `worktree_teardown`) through a shell in `cwd`, at most 10
 * minutes. `env` is added to this process's environment. The output is kept out of the report.
 */
export function runProjectCommand(
  spawn: SpawnShell,
  command: string,
  cwd: string,
  env?: Record<string, string>
): ProjectCommandResult {
  const run = spawn(command, {
    cwd,
    shell: true,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    maxBuffer: 256 * 1024 * 1024,
    timeout: PROJECT_COMMAND_TIMEOUT_MINUTES * 60 * 1000,
    ...(env ? { env: { ...process.env, ...env } } : {}),
  });
  if (!run.error && run.status === 0) return { ok: true };
  const lines = String(run.stderr || run.stdout || "")
    .trim()
    .split("\n");
  const last = lines[lines.length - 1];
  const ended = run.error ? run.error.message : `exit ${run.status ?? run.signal}`;
  return {
    ok: false,
    detail: last ? `${ended}: ${last}` : ended,
    how: run.error?.code === "ETIMEDOUT" ? `timed out after ${PROJECT_COMMAND_TIMEOUT_MINUTES} minutes` : ended,
    firstLine: (lines[0] ?? "").trim(),
  };
}

// ── which command may run ───────────────────────────────────────────────────

const CONFIG = ".claude/maestro.json";

/**
 * The ref whose config `mark-merged` and `finish-worker` trust: the local default branch. With `origin/HEAD`
 * unset, the branch the main checkout is on, unless that is a task or freeform branch. `null`: none.
 */
export function teardownConfigRef(git: GitRunner, projectDir: string): string | null {
  const def = defaultBranch(git, projectDir);
  if (def) return `refs/heads/${def}`;
  const head = git(projectDir, ["symbolic-ref", "--quiet", "--short", "HEAD"]);
  const name = head.out.trim();
  if (!head.ok || !name || /^(?:task|freeform)-/.test(name)) return null;
  return `refs/heads/${name}`;
}

/**
 * The teardown command in the config COMMITTED at `ref`, or `null`. A project that does not track the file (an
 * ignored install) has no committed copy anywhere, so the main checkout's own file counts. Any doubt is `null`.
 */
export function trustedTeardownCommand(git: GitRunner, projectDir: string, ref: string | null): string | null {
  if (!ref) return null;
  const tracked = git(projectDir, ["ls-tree", "--name-only", ref, "--", CONFIG]);
  if (!tracked.ok) return null;
  if (tracked.out.trim()) {
    const text = git(projectDir, ["show", `${ref}:./${CONFIG}`, "--"]);
    if (!text.ok) return null;
    try {
      return resolveLandingSettings(JSON.parse(text.out)).worktreeTeardown;
    } catch {
      return null;
    }
  }
  const staged = git(projectDir, ["ls-files", "--", CONFIG]);
  return staged.ok && !staged.out.trim() ? readLandingSettings(projectDir).worktreeTeardown : null;
}

// ── the command and its words ───────────────────────────────────────────────

/** `{path}` replaced by the worktree's absolute path, quoted for the shell where it needs it. */
export function teardownCommandFor(command: string, worktree: string): string {
  return command.split("{path}").join(shellQuoteIfNeeded(worktree));
}

export function teardownEnv(worktree: string, branch: string, task: string | null): Record<string, string> {
  return { MAESTRO_WORKTREE_PATH: worktree, MAESTRO_TASK_BRANCH: branch, MAESTRO_TASK_FILE: task ?? "" };
}

/** The `!` command that reruns the teardown by hand. `sh -c` so the variables reach every part of a compound command. */
export function teardownRerun(command: string, env: Record<string, string>): string {
  const vars = Object.entries(env).map(([k, v]) => `${k}=${v ? shellQuoteIfNeeded(v) : "''"}`);
  return `! ${vars.join(" ")} sh -c ${shellQuoteIfNeeded(command)}`;
}

/** The host command that deletes a task branch once its worktree is gone. */
export function branchDeleteCommand(root: string, branch: string, flag: "-d" | "-D" = "-d"): string {
  return `! git -C ${shellQuoteIfNeeded(root)} branch ${flag} ${shellQuoteIfNeeded(branch)}`;
}

// ── the teardown of one worktree ────────────────────────────────────────────

export interface TeardownInput {
  git: GitRunner;
  run: (command: string, cwd: string, env: Record<string, string>) => ProjectCommandResult;
  /** The main checkout's project directory: where the command runs. */
  root: string;
  /** From `trustedTeardownCommand`. */
  command: string | null;
  worktree: string;
  branch: string;
  /** The task's file name; `null` for a freeform worktree. */
  task: string | null;
  /** `isContainerWorker()`: nothing runs, the host commands are printed. */
  inContainer: boolean;
  branchFlag?: "-d" | "-D";
}

export type TeardownOutcome =
  /** No setting, or a worktree that is not clean: go on exactly as without a teardown. */
  | { kind: "none" }
  | { kind: "ran"; ok: boolean; note: string }
  /** In a container: the worktree must stay until the host ran the teardown, which needs its files. */
  | { kind: "handed"; note: string };

/**
 * Tear down `worktree` when a command is set and the worktree is clean (`git status --porcelain` empty). Never
 * throws and never blocks the removal: a failure is one note with the command to rerun.
 */
export function tearDownWorktree(input: TeardownInput): TeardownOutcome {
  const { git, root, command, worktree, branch } = input;
  if (!command || path.resolve(worktree) === path.resolve(root)) return { kind: "none" };
  const status = git(worktree, ["status", "--porcelain"]);
  if (!status.ok || status.out.trim()) return { kind: "none" };

  const line = teardownCommandFor(command, worktree);
  const env = teardownEnv(worktree, branch, input.task);
  const rerun = teardownRerun(line, env);
  if (input.inContainer)
    return {
      kind: "handed",
      note:
        `kept worktree ${worktree} and branch ${branch}: the project's worktree teardown runs on the host only, and needs the worktree's files. ` +
        `Run on the host from ${root}, in this order:\n  ${rerun}\n` +
        `  ! git -C ${shellQuoteIfNeeded(root)} worktree remove ${shellQuoteIfNeeded(worktree)}\n` +
        `  ${branchDeleteCommand(root, branch, input.branchFlag)}`,
    };

  const result = input.run(line, root, env);
  if (result.ok) return { kind: "ran", ok: true, note: `ran the worktree teardown for ${worktree}: ${line}` };
  return {
    kind: "ran",
    ok: false,
    note:
      `the worktree teardown failed (${result.how}${result.firstLine ? `: ${result.firstLine}` : ""}): ${line}\n` +
      `  The worktree's own resources may be left behind. To run it again on the host, from ${root}:\n  ${rerun}`,
  };
}

/** What a removal that failed says about the teardown: that it already ran, or ran and failed; else nothing. */
export function teardownRanNote(teardown: TeardownOutcome): string {
  return teardown.kind === "ran"
    ? `the worktree teardown already ran for it${teardown.ok ? "" : " and failed (see above)"}; `
    : "";
}

/** What a removal that failed adds to its note: whether the teardown ran, and the branch command for afterwards. */
export function afterFailedRemoval(
  root: string,
  branch: string,
  teardown: TeardownOutcome,
  flag: "-d" | "-D" = "-d"
): string {
  return `${teardownRanNote(teardown)}after removing the worktree, delete its branch on the host:\n  ${branchDeleteCommand(root, branch, flag)}`;
}
