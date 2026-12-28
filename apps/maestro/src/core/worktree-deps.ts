// Installed-dependency check for a task worktree — `fs`/`path` only, so it can ship in the
// `maestro-session` bundle.
//
// A fresh `git worktree add` checkout has no `node_modules`, so a test or review step run there can
// only read code. The design is "detect and stop": name the package manager from the lockfile, and when
// dependencies are missing print a STOP notice with the exact install command. Maestro's scripts never
// run an install themselves, and no install is added to `excludedCommands` or `permissions.allow`:
// several Maestro scripts run unsandboxed, so a postinstall script would escape the sandbox.
//
// `311`: who runs the command. By default the agent cannot install (the Bash sandbox blocks package
// installs), so the notice names the `!` command the USER runs. One exception: the guardrails opt-in
// (`GUARDRAILS_PNPM_STORE` in the settings env, set by claude-tools' setup-claude-guardrails) lets the
// agent run one exact pnpm command, sandboxed, in a linked worktree with a `pnpm-lock.yaml` and no
// `node_modules`. When that variable is set and non-empty, the worktree is a linked one whose only
// lockfile is pnpm's, and this is not a Docker worker (`MAESTRO_WORKER_RUNTIME=docker`), the notice tells
// the agent to run that command itself, once, and on failure to hand the user the plain `!` command.
// Every other case (variable unset or empty; npm, yarn, bun; unknown or ambiguous lockfiles; a Docker
// worker; a host manager preparing a Docker worker, which returns before the notice through
// MAESTRO_WORKER_INSTALL_FOLLOWS in maestro-task-status.cjs) keeps the user's-step text.
//
// `311` partial-install investigation (path: a real install in throwaway linked worktrees of fixture
// repos under /tmp/claude-1000/, with a throwaway HOME and store; pnpm 12.10.1, Linux; the guard allowed
// it). Results: a fetch failure (bad lockfile integrity) and an install killed mid-fetch left
// `node_modules` holding only `.pnpm`, which `hasInstalledModules` already counts as missing. A failing
// root `postinstall` exited 1 AFTER linking, with `.modules.yaml` and the top-level links written, so
// `.modules.yaml` marks "linked", not "succeeded", and no file pnpm leaves tells a failed run from a good
// one. Outcome: the fallback, no marker change; the notice says a non-zero exit means not installed,
// even when the STOP is gone.
//
// `323` macOS failure (ERR_PNPM_INVALID_NODE_VERSION, 'The nodeVersion setting is "24.12.0\nv25.8.2"').
// Cause, reproduced in a $TMPDIR fixture on the host, sandboxed: pnpm 12 (a Rust binary) learns the
// node version by spawning `node --version` and taking its whole stdout, minus a leading `v`. Rust
// spawns through macOS `posix_spawnp`, and in the Seatbelt sandbox that call, for a PATH entry the
// sandbox may execute but not read (here an nvm folder under the read-denied home, ahead of
// /opt/homebrew/bin), starts that node (it prints v24.12.0) yet goes on down PATH and starts the next
// node too (v25.8.2), both writing into the same pipe. A shell's or execvp's lookup starts only one,
// which is why `node --version` and the manager's separate probes looked clean. Not a pnpm setting,
// not HOME state (a throwaway HOME fails the same way); removing the folder from PATH makes the exact
// command exit 0. So the printed command is unchanged, and the notice names this cause so a manager on
// such a host knows the `!` install is expected; the lasting fix is the user's PATH.

import fs from "node:fs";
import path from "node:path";
import { isContainerWorker } from "./docker-worker.js";

export type PackageManager = "pnpm" | "npm" | "yarn" | "bun";

const LOCKFILES: ReadonlyArray<{ file: string; manager: PackageManager }> = [
  { file: "pnpm-lock.yaml", manager: "pnpm" },
  { file: "package-lock.json", manager: "npm" },
  { file: "yarn.lock", manager: "yarn" },
  { file: "bun.lock", manager: "bun" },
  { file: "bun.lockb", manager: "bun" },
];

export type PackageManagerDetection =
  | { kind: "detected"; manager: PackageManager; lockfile: string }
  | { kind: "ambiguous"; lockfiles: string[] }
  | { kind: "unknown" };

/** Name the package manager from the lockfile(s) in `dir`. Several managers' lockfiles is ambiguous. */
export function detectPackageManager(dir: string): PackageManagerDetection {
  const found = LOCKFILES.filter((l) => fs.existsSync(path.join(dir, l.file)));
  const managers = new Set(found.map((l) => l.manager));
  if (managers.size === 0) return { kind: "unknown" };
  if (managers.size > 1) return { kind: "ambiguous", lockfiles: found.map((l) => l.file) };
  return { kind: "detected", manager: found[0].manager, lockfile: found[0].file };
}

/** The install command for `manager` targeting `dir`, as the user would type it after `!`. */
export function installCommand(manager: PackageManager, dir: string): string {
  const q = JSON.stringify(dir);
  switch (manager) {
    case "pnpm":
      return `pnpm --dir ${q} install`;
    case "npm":
      return `npm --prefix ${q} install`;
    case "yarn":
      return `yarn --cwd ${q} install`;
    case "bun":
      return `bun install --cwd ${q}`;
  }
}

export type DependencyStatus =
  | { state: "not-applicable" }
  | { state: "installed" }
  | { state: "missing"; detection: PackageManagerDetection; command: string | null };

const INSTALL_MARKERS = [".modules.yaml", ".package-lock.json", ".yarn-integrity"];

/**
 * A `node_modules` counts only when something was installed into it: a package entry, or the
 * install marker a package manager writes. A directory holding only tool state (pnpm creates
 * `.pnpm-task-run-state-v1` even on a failed run) is not an install.
 */
function hasInstalledModules(nodeModules: string): boolean {
  let entries: string[];
  try {
    entries = fs.readdirSync(nodeModules);
  } catch {
    return false;
  }
  return entries.some((e) => !e.startsWith(".") || INSTALL_MARKERS.includes(e));
}

/**
 * Whether `dir` (a worktree root) has its dependencies. No `package.json` means nothing to install.
 * Otherwise a `node_modules` directory is what "installed" means; when it is absent `command` is the
 * install command, or null when the lockfile does not name exactly one manager.
 */
export function dependencyStatus(dir: string): DependencyStatus {
  if (!fs.existsSync(path.join(dir, "package.json"))) return { state: "not-applicable" };
  if (hasInstalledModules(path.join(dir, "node_modules"))) return { state: "installed" };
  const detection = detectPackageManager(dir);
  const command = detection.kind === "detected" ? installCommand(detection.manager, dir) : null;
  return { state: "missing", detection, command };
}

/**
 * `311`: the one install the guardrails opt-in lets the agent run in the sandbox, printed with
 * `$TMPDIR` and `$GUARDRAILS_PNPM_STORE` literal so the agent's own shell expands them. Every flag is
 * kept: the guard matches the command exactly. `--config.side-effects-cache-readonly=true` because,
 * without it, pnpm writes the side-effects cache into the shared store and caches Electron without its
 * binary (ELECTRON_SKIP_BINARY_DOWNLOAD skips the download), which a later install elsewhere then reuses
 * as if complete (measured on Linux with pnpm 12.10.1).
 */
export function sandboxedPnpmInstallCommand(dir: string): string {
  return (
    `XDG_RUNTIME_DIR=$TMPDIR ELECTRON_SKIP_BINARY_DOWNLOAD=1 pnpm --dir ${JSON.stringify(dir)} install ` +
    '--frozen-lockfile --store-dir "$GUARDRAILS_PNPM_STORE" --config.side-effects-cache-readonly=true'
  );
}

/** `323`: the known macOS cause of one failure of that command, so the `!` fallback reads as expected. */
const PNPM_NODE_VERSION_CAUSE =
  " Known cause on macOS: ERR_PNPM_INVALID_NODE_VERSION naming two node versions on two lines means a node folder " +
  "on the session's PATH that the sandbox can run but not read (an nvm folder under the home directory, say) comes " +
  "before the usable node, so pnpm reads both nodes' --version. There the `!` install above is expected; tell the user " +
  "the lasting fix is theirs: remove that folder from the PATH Claude Code starts with.\n";

/** A linked git worktree has a `.git` FILE (the main checkout has a directory). */
function isLinkedWorktree(dir: string): boolean {
  try {
    return fs.statSync(path.join(dir, ".git")).isFile();
  } catch {
    return false;
  }
}

/** `311`: whether the guardrails opt-in lets the agent install `dir`'s pnpm dependencies itself. */
function sandboxedInstallApplies(dir: string, detection: PackageManagerDetection): boolean {
  return (
    !!process.env.GUARDRAILS_PNPM_STORE &&
    !isContainerWorker() &&
    detection.kind === "detected" &&
    detection.manager === "pnpm" &&
    isLinkedWorktree(dir)
  );
}

/**
 * Who reads the notice. `worker-worktree` is the epic manager preparing a host worker's worktree: the
 * worktree is a sibling folder (`<repo>-task-NNN`), which the manager's own sandbox may not write.
 */
export type NoticeReader = "session" | "worker-worktree";

/**
 * The stop message for a worktree with missing dependencies, or null when nothing is missing. It
 * never guesses a command: an unknown or ambiguous lockfile setup gets guidance instead.
 */
export function missingDependenciesNotice(dir: string, reader: NoticeReader = "session"): string | null {
  const status = dependencyStatus(dir);
  if (status.state !== "missing") return null;
  const head =
    `STOP: the worktree ${dir} has no installed dependencies (no node_modules), so tests, lint and builds cannot run there. ` +
    "Do NOT dispatch @test or @reviewer, and do NOT report the task as tested, until it is installed. " +
    "Never install any other way, symlink node_modules or work around it; `done` refuses too. ";
  const tail =
    " Installing is the user's step (package installs cannot run in the agent sandbox). Then re-run this same command to confirm.\n";
  const { detection, command } = status;
  if (command && detection.kind === "detected" && sandboxedInstallApplies(dir, detection)) {
    const who =
      reader === "worker-worktree"
        ? `You are preparing a host worker: run it yourself only if your own sandbox can write ${dir} (the sibling task worktree <repo>-task-NNN); ` +
          "if it cannot, do not run it, and ask the user to run the `!` command below instead. "
        : "";
    return (
      `${head}This project opts in with GUARDRAILS_PNPM_STORE (pnpm, from ${detection.lockfile}). ${who}` +
      "Run this command yourself, once, alone in the call (nothing chained before or after it), with a 10-minute timeout (600000 ms), " +
      "and install in no other way:\n" +
      `  ${sandboxedPnpmInstallCommand(dir)}\n` +
      " On exit 0, re-run this same Maestro command to confirm no STOP: remains. " +
      "A non-zero exit means NOT installed, even if the STOP: is gone: do not retry, and ask the user to run this:\n" +
      `  ! ${command}\n` +
      " Then re-run this same Maestro command to confirm.\n" +
      PNPM_NODE_VERSION_CAUSE
    );
  }
  if (command && detection.kind === "detected") {
    return `${head}Ask the user to run this (${detection.manager}, from ${detection.lockfile}):\n  ! ${command}\n${tail}`;
  }
  const why =
    detection.kind === "ambiguous"
      ? `More than one package manager's lockfile is present (${detection.lockfiles.join(", ")})`
      : "No recognised lockfile (pnpm-lock.yaml, package-lock.json, yarn.lock, bun.lock, bun.lockb) is present";
  return `${head}${why}, so no install command is guessed. Ask the user which package manager this project uses and to install the dependencies in ${dir} with it.${tail}`;
}
