// The containerized worker runtime (`175`): run an epic's /maestro worker sessions inside a
// per-project Docker container instead of on the host.
//
// This module is pure planning plus the few file writes a launch needs (a build context, a
// filtered copy of settings.local.json). It never spawns a process and never reads the worker
// token's VALUE into anything it returns that could be logged: the wrapper script
// `plugins/maestro/scripts/maestro-worker-runtime.cjs` owns every `docker`/`claude`/`git` spawn and
// passes the token to `docker run` through the environment (`-e CLAUDE_CODE_OAUTH_TOKEN`, no value
// in argv). `fs`/`path`/`os`/`crypto` only, so the bundle runs under bare node.

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  APPROVALS_DIR_ENV,
  APPROVALS_REL,
  resolveApprovalsInManager,
  resolveManagerApproval,
} from "./manager-approval.js";
import type { MaestroConfigV3 } from "./types.js";
import { readJsonSafe } from "./config.js";
import { gitdirOf, realPathOrResolved, shellQuoteAlways } from "./runtime-helpers.js";
import { worktreeBranchFor, worktreePathFor } from "./worktree.js";
import {
  CONTAINER_HERDR_HOOK,
  HERDR_STATE_FILE_ENV,
  HERDR_STATE_FILE_NAME,
  herdrHookSettings,
  herdrStateScript,
} from "./worker-herdr-relay.js";
import type { StatusLineSetting } from "./worker-status-line.js";
import {
  CONTAINER_HOOKS_ENV,
  MANAGED_SETTINGS_PATH,
  removeHooksWhere,
  scriptNameIn,
  type Settings,
} from "./hook-arbitration.js";
import { HOOK_REGISTRATIONS } from "./hook-registrations.js";

export type WorkerRuntime = "host" | "docker";

export const WORKER_RUNTIME_ENV = "MAESTRO_WORKER_RUNTIME";
/** Where the launch command the spawn list prints finds the wrapper, relative to the main checkout. */
export const WORKER_RUNTIME_SCRIPT = ".claude/scripts/maestro-worker-runtime.cjs";
/** Relative to the host user's home: the `claude setup-token` token, mode 600. */
export const WORKER_TOKEN_REL = path.join(".config", "maestro", "worker-token");
export const CONTAINER_USER = "worker";
export const CONTAINER_HOME = "/home/worker";
/**
 * `273`: Debian trixie, not bookworm. Checked 2026-12-08 against the Debian package indexes: bookworm ships
 * git 1:2.39.5 and bookworm-backports carries NO `git` package at all, so backports cannot give 2.42+;
 * trixie ships git 1:2.47.3 (`git worktree add --orphan` arrived in 2.42). `node:22-trixie-slim` exists on
 * Docker Hub. Anything else the image installs (python3, just, rustup, the claude CLI) comes from apt or npm
 * and is unaffected by the Debian release.
 */
export const BASE_IMAGE = "node:22-trixie-slim";
/** `273`: the node major the base image ships; it stays first on PATH, so `worker_image.node` never lists it. */
export const DEFAULT_NODE_MAJOR = 22;
/** `273`: the official-image variant an extra node major is copied from (same Debian release as the base). */
export const EXTRA_NODE_VARIANT = "trixie-slim";
/** `273`: where extra node major `N` lives in the image: `/opt/node/N/bin/node` (with its `npm` and `npx`). */
export const EXTRA_NODE_DIR = "/opt/node";
/**
 * `216`: where the persistent pnpm store (a named docker volume shared by every worker of a project)
 * appears in a container. The image creates it owned by the container user, so the volume starts
 * writable by the worker; `pnpm install` then reuses every package an earlier worker fetched.
 */
export const CONTAINER_PNPM_STORE = "/pnpm-store";
/**
 * `216`, `261`: the `just` the image installs (from npm, prebuilt binary) when the project has a justfile.
 * An exact pin, so builds stay reproducible. 1.59.0 is the newest rust-just on the npm registry as of
 * 2026-12-07 (read from the registry, not guessed). Verified 2026-12-07 by the user's real image build on the
 * host (`262`): `just --version` inside the image printed 1.59.0 (with a test worker_image setting, jq 1.6
 * and cargo 1.80.0 were present too).
 */
export const JUST_NPM_PACKAGE = "rust-just@1.59.0";
/** `177`: where the host's approvals directory appears inside a worker container (read-only). */
export const CONTAINER_APPROVALS_DIR = `${CONTAINER_HOME}/${APPROVALS_REL.split(path.sep).join("/")}`;

/**
 * Mounted read-only over the bind-mounted repo, relative to the repo root. `189`: `.git` itself, so a
 * worker cannot rewrite the host's index or HEAD from its stale view. It is a directory mount on
 * purpose: a single-file mount stops protecting once the host replaces that file by rename.
 */
export const READONLY_PATHS = [
  ".claude/settings.json",
  ".claude/settings.local.json",
  ".claude/scripts",
  ".claude/hooks",
  ".git",
  ".git/hooks",
  ".git/config",
] as const;

/**
 * `256`: the folders of the main checkout a container's scripts legitimately write, each mounted writable
 * over the read-only repository root as a WHOLE folder, never per file: every record in them is written
 * atomically (a temp file renamed over the old one), and a rename over a single-file bind mount fails.
 * Entries and subfolders created after launch are covered too. The writes are listed, from the code, in
 * `.claude/maestro-tasks/notes/256-main-checkout-writes.md`. Everything else in the main checkout
 * (source, docs, `.claude/skills`, `.claude/rules`, nested `.claude` folders, root config files) is
 * read-only, and `MAESTRO_WORKER_WORKTREE` names the place to write instead.
 */
export const SHARED_WRITABLE_DIRS = [
  ".claude/maestro-tasks",
  ".claude/epics",
  // `235`: task scopes, a manager's state for a lone task in no epic.
  ".claude/managed-tasks",
  ".claude/channels",
  ".claude/maestro_sessions",
  ".claude/maestro-metrics",
  ".claude/logs",
] as const;

/** `256`: the task worktree's path, set on the container so a refused write can name where to write instead. */
export const WORKER_WORKTREE_ENV = "MAESTRO_WORKER_WORKTREE";

/**
 * `189`: mounted writable again over the read-only `.git`, those that exist: what a worktree, its
 * commits and its own branch need. `refs` holds every branch, so the mounts do NOT stop a worker from
 * writing another branch's ref (the default branch included).
 */
export const GIT_WRITABLE_PATHS = [".git/objects", ".git/refs", ".git/logs", ".git/lfs", ".git/rr-cache"] as const;

/**
 * `281`: `.git/worktrees` holds every worktree's admin directory. It is mounted read-only, and only the
 * worker's own `.git/worktrees/<name>` (`worktreeAdminDir`) is mounted writable over it, so a sibling's
 * registration can be neither pruned, removed nor moved from a container (inside, every sibling looks
 * missing and `git worktree prune` would delete its admin directory on the host). The agent's own
 * container NEVER gets it writable: with no own entry `workerMounts` throws. Only a launcher-run step with
 * no agent in it (`agentFree`: the prepare step that runs `git worktree add`, the install) may mount it
 * writable, and only while the own entry does not exist yet.
 */
export const WORKTREES_ADMIN_PATH = ".git/worktrees";

/**
 * `281`: the container's git config through `GIT_CONFIG_COUNT`/`KEY_n`/`VALUE_n` (`.git/config` is read-only,
 * so the environment is the way): a worktree is never pruned by age, so `git gc --auto` cannot delete
 * a registration that looks missing.
 */
export const CONTAINER_GIT_CONFIG: ReadonlyArray<readonly [string, string]> = [["gc.worktreePruneExpire", "never"]];

/** `281`: the `-e` arguments setting `CONTAINER_GIT_CONFIG`. */
export function containerGitConfigArgs(): string[] {
  const args = ["-e", `GIT_CONFIG_COUNT=${CONTAINER_GIT_CONFIG.length}`];
  CONTAINER_GIT_CONFIG.forEach(([k, v], i) =>
    args.push("-e", `GIT_CONFIG_KEY_${i}=${k}`, "-e", `GIT_CONFIG_VALUE_${i}=${v}`)
  );
  return args;
}

/**
 * `281`: the host path of the worker's own admin directory (`<repo>/.git/worktrees/<name>`), read from
 * its worktree's `.git` file; null when the worktree does not exist yet, the file is unreadable or it
 * names anything outside the repository's `.git/worktrees`. The `.git` file is writable by the agent, so
 * its word alone is not trusted: the entry counts only when its name is the worktree folder's own name AND
 * its `gitdir` file points back to this worktree's `.git`. An entry pointed at a sibling fails both checks.
 *
 * `317`: the folders are compared resolved (realpath), because git records the resolved path of a
 * repository reached through a symlink (macOS's `/tmp` is `/private/tmp`) while `repoRoot` may not be.
 * The answer is spelled under the given `repoRoot`, the base every mount of `workerMounts` uses.
 */
export function worktreeAdminDir(repoRoot: string, worktreePath: string | null): string | null {
  if (!worktreePath) return null;
  try {
    const dir = gitdirOf(worktreePath);
    if (!dir) return null;
    const real = (p: string) => fs.realpathSync(p);
    const parent = path.join(repoRoot, WORKTREES_ADMIN_PATH);
    if (path.basename(dir) !== path.basename(worktreePath)) return null;
    if (real(path.dirname(dir)) !== real(parent)) return null;
    if (!fs.statSync(dir).isDirectory()) return null;
    const back = fs.readFileSync(path.join(dir, "gitdir"), "utf8").trim();
    if (real(path.resolve(dir, back)) !== real(path.join(worktreePath, ".git"))) return null;
    return path.join(parent, path.basename(dir));
  } catch {
    return null;
  }
}

/**
 * `191`: read-only file mounts laid over the writable `.git/refs`, those that exist: `packed-refs` and the
 * default branch's loose ref file. A ref update writes a lock file and renames it over the ref, and a
 * rename over a bind mount fails, so `git branch -f main` or `git update-ref refs/heads/main` cannot move
 * the host's default branch from a container. Any other branch's ref is guarded by the
 * `reference-transaction` hook (`refGuardScript`) alone.
 */
export const REF_GUARD_READONLY_PATHS = [".git/packed-refs"] as const;

/** `191`: the task branch the worker may move (`task-NNN`), set on the container by the launcher. */
export const WORKER_BRANCH_ENV = "MAESTRO_WORKER_BRANCH";

/**
 * `199`: printed once per launch. A rebase or reset in the container prints `Unable to create
 * '.git/packed-refs.lock': Read-only file system` because `packed-refs` is mounted read-only on purpose
 * (`191`); the git command itself still succeeds and the guard hook removes the leftover pseudo-refs.
 */
export const REF_GUARD_LOCK_NOTE =
  "maestro worker: a git rebase or reset in the container may print \"Unable to create '.git/packed-refs.lock': Read-only file system\". That is expected and harmless: packed-refs is read-only so the worker cannot move the default branch.";

/** `191`: first line of the guard hook, so the launcher can tell its own hook from one the user wrote. */
export const REF_GUARD_MARKER = "# maestro-ref-guard (191)";

/**
 * `191`: the `reference-transaction` hook the launcher installs in the host repository's hooks directory
 * (mounted read-only in a container, so a worker cannot edit it). It does nothing outside a Maestro
 * Docker worker, so it never gets in the host's way. In a worker it rejects, before any ref moves, an
 * update to a ref under `refs/` except the worker's own task branch (`MAESTRO_WORKER_BRANCH`) and the
 * refs a rebase, stash or bisect writes (`refs/rewritten/`, `refs/stash`, `refs/bisect/`,
 * `refs/worktree/`). Pseudo-refs outside `refs/` (`HEAD`, `ORIG_HEAD`, `AUTO_MERGE`, ...) pass: they
 * move no branch. With no own branch named every branch is refused. POSIX sh: the image has no bash
 * requirement.
 */
export function refGuardScript(): string {
  return `#!/bin/sh
${REF_GUARD_MARKER}
# Rejects a Maestro Docker worker's update to any ref but its own task branch. A no-op everywhere else.
if [ "$${WORKER_RUNTIME_ENV}" != "docker" ]; then
  cat >/dev/null
  exit 0
fi
# \`199\`: git deletes CHERRY_PICK_HEAD, REVERT_HEAD, REBASE_HEAD and AUTO_MERGE through a ref transaction,
# which locks the read-only packed-refs and aborts. The file is then left behind and later makes git status
# claim a cherry-pick is in progress and a commit reuse its author and date. Remove it here: a plain file
# delete in the worktree's git directory takes no packed-refs lock.
if [ "$1" = "aborted" ]; then
  while read -r old new ref; do
    case "$ref" in
      CHERRY_PICK_HEAD|REVERT_HEAD|REBASE_HEAD|AUTO_MERGE)
        case "$new" in
          *[!0]*) ;;
          *) f="$(git rev-parse --git-path "$ref" 2>/dev/null)" && [ -n "$f" ] && rm -f "$f" ;;
        esac
        ;;
    esac
  done
  exit 0
fi
if [ "$1" != "prepared" ]; then
  cat >/dev/null
  exit 0
fi
own="$${WORKER_BRANCH_ENV}"
while read -r old new ref; do
  case "$ref" in
    "refs/heads/$own"|refs/stash|refs/rewritten/*|refs/bisect/*|refs/worktree/*) continue ;;
    refs/*)
      if [ -z "$own" ]; then
        echo "maestro: refusing to update $ref: this worker has no task branch of its own to move." >&2
      else
        echo "maestro: refusing to update $ref from a worker container: only $own may move here. The host moves the default branch and every other branch (merge runs on the host)." >&2
      fi
      exit 1
      ;;
    *) continue ;;
  esac
done
exit 0
`;
}

export type RefGuardInstall =
  { ok: true; path: string; changed: boolean } | { ok: false; path: string; message: string };

/**
 * `191`: write the guard hook into `hooksDir` (created if missing, mode 755). Refreshes a copy it wrote
 * earlier; never overwrites a `reference-transaction` hook of the user's own (the message says how to
 * keep both).
 */
export function installRefGuard(hooksDir: string): RefGuardInstall {
  const file = path.join(hooksDir, "reference-transaction");
  const want = refGuardScript();
  let have: string | null = null;
  try {
    have = fs.readFileSync(file, "utf8");
  } catch {
    have = null;
  }
  if (have !== null && !have.includes(REF_GUARD_MARKER))
    return {
      ok: false,
      path: file,
      message:
        `${file} is a reference-transaction hook this project already has, so Maestro did not replace it and a worker container is NOT stopped from moving branches other than its own. ` +
        `Run the guard from it (the first lines of ${file} are Maestro's own when it installs it), or move yours aside and launch again. ` +
        `The default branch's ref file and packed-refs are still mounted read-only.`,
    };
  if (have === want) {
    fs.chmodSync(file, 0o755);
    return { ok: true, path: file, changed: false };
  }
  fs.mkdirSync(hooksDir, { recursive: true });
  fs.writeFileSync(file, want, { mode: 0o755 });
  fs.chmodSync(file, 0o755);
  return { ok: true, path: file, changed: true };
}

/** `189`: the writable git directories the launcher creates on the host first; git may not have yet. */
export const GIT_REQUIRED_DIRS = [".git/objects", ".git/refs", ".git/logs", ".git/worktrees"] as const;

/**
 * `189`: the default branch's commit on the host when the worker was launched. The container's own view
 * of that ref can be stale, so the task worktree starts from this commit.
 */
export const WORKER_BASE_ENV = "MAESTRO_WORKER_BASE";

/**
 * 220: set only on the launcher's prepare step, which runs only when the launcher's own in-container
 * install follows. worker-worktree then leaves out its "install the dependencies yourself" STOP block.
 */
export const WORKER_INSTALL_FOLLOWS_ENV = "MAESTRO_WORKER_INSTALL_FOLLOWS";

/**
 * npm packages a hook can need at runtime that the container does not have, with the version the
 * image pins. A plugin or project hook that names one of them (`require("ts-morph")` in its
 * scripts) gets it installed globally; Node finds a global package through `NODE_PATH`. A Stop hook
 * failed in a probe because ts-morph was missing. Anything else is passed to `image` as
 * `--with-package name@version`.
 */
export const KNOWN_HOOK_PACKAGES: Readonly<Record<string, string>> = {
  "ts-morph": "28.0.0",
};

/**
 * `176`: true inside a containerized worker. The docker launcher sets WORKER_RUNTIME_ENV=docker on
 * the container; the epic CLI words its output differently there (no SendMessage or ListAgents:
 * the manager watches the inbox and answers by herdr pane input).
 */
export function isContainerWorker(env: Record<string, string | undefined> = process.env): boolean {
  return env[WORKER_RUNTIME_ENV]?.trim().toLowerCase() === "docker";
}

/**
 * `179`: the instruction for a refresh of the tracked runtime (`pnpm refresh:runtime`). In a
 * containerized worker `.claude/scripts` and `.claude/settings.json` are mounted read-only by design,
 * so the command cannot run there: the user runs it on the host. `258`: a containerized worker works
 * in its own task worktree, so the request is ONE exact command naming that worktree by absolute path,
 * `pnpm --dir <worktree> refresh:runtime` (run in the main checkout it would rewrite main's config and
 * leave the worktree's mirrors stale). `worktree` is the worker's own top-level folder; absent, the words
 * say how to read it (`git rev-parse --show-toplevel`), never a guessed path. The request comes once the
 * plugin changes are complete and BEFORE the commit stop: the worker waits, then re-runs the parity test
 * and the tests its change affects (`298`: the full verification runs once, at the landing), and only then
 * sends the commit request with that result. A host worker keeps the
 * original wording (a sandboxed one still hands the user `! pnpm refresh:runtime`).
 */
export function refreshRuntimeWords(env: Record<string, string | undefined> = process.env, worktree?: string): string {
  if (!isContainerWorker(env))
    return "run `pnpm refresh:runtime` (a sandboxed agent hands the user `! pnpm refresh:runtime`)";
  const where = worktree?.trim();
  const command = where
    ? `\`pnpm --dir ${where} refresh:runtime\``
    : "`pnpm --dir <worktree> refresh:runtime` with <worktree> the absolute path `git rev-parse --show-toplevel` prints in this session";
  return (
    "run `pnpm refresh:runtime` on the HOST, not in this container: `.claude/scripts` and `.claude/settings.json` are read-only here by design. " +
    `Ask once, when your plugin changes are complete and BEFORE the commit stop, for exactly ${command} (the user pastes it with the \`!\` prefix; never plain \`pnpm refresh:runtime\`, which would refresh the main checkout). ` +
    "Under manager approval send that request to the manager, who relays it; with no manager, ask the user in your own pane. " +
    "Wait until it is said to have run, then re-run the parity test and the tests your change affects, not the full verification (it runs once, at the landing), and only then send the commit request with the green result. " +
    "A parity failure caused only by the missing refresh is never reported as a red suite"
  );
}

/**
 * The one reader of `worker_runtime`: `docker` only for the exact string "docker" (trimmed,
 * case-insensitive); everything else, including absent, blank, unknown or a wrong-version config,
 * is `host`.
 */
export function resolveWorkerRuntime(cfg: MaestroConfigV3 | null): WorkerRuntime {
  if (!cfg || cfg.version !== 3) return "host";
  const v: unknown = cfg.worker_runtime;
  return typeof v === "string" && v.trim().toLowerCase() === "docker" ? "docker" : "host";
}

/** `187`: Claude Code's experimental Code Mode switch. Ignored in project settings, so it is passed as a container env var. */
export const CODE_MODE_ENV = "CLAUDE_CODE_EXPERIMENTAL_CODE_MODE";

/**
 * `187`: the one reader of `worker_code_mode`. True only for a version 3 config whose runtime is
 * `docker` and whose `worker_code_mode` is exactly the boolean `true`; anything else, a string "true"
 * included, is off. Code Mode is a container setting here: a host worker never gets it.
 */
export function resolveWorkerCodeMode(cfg: MaestroConfigV3 | null): boolean {
  if (!cfg || cfg.version !== 3) return false;
  const v: unknown = cfg.worker_code_mode;
  return v === true && resolveWorkerRuntime(cfg) === "docker";
}

/** `313`: the /maestro page's read of the worker-runtime slice (IPC `data:worker-runtime` and its `set` reply). */
export interface WorkerRuntimeView {
  workerRuntime: WorkerRuntime;
  managerApproval: boolean;
  approvalsInManager: boolean;
  workerCodeMode: boolean;
}

/**
 * `313`: the resolved worker-runtime slice, each field through its one reader. Never throws: a `null`
 * config (no project open, or no file) reads back the defaults (host, everything off).
 */
export function workerRuntimeView(cfg: MaestroConfigV3 | null): WorkerRuntimeView {
  return {
    workerRuntime: resolveWorkerRuntime(cfg),
    managerApproval: resolveManagerApproval(cfg),
    approvalsInManager: resolveApprovalsInManager(cfg),
    workerCodeMode: resolveWorkerCodeMode(cfg),
  };
}

/** The full model ids Code Mode accepts, by the alias that names their family. */
const CODE_MODE_FULL_IDS: Record<string, string> = {
  opus: "claude-opus-5-5",
  sonnet: "claude-sonnet-5-5",
  haiku: "claude-haiku-5-5",
  fable: "claude-fable-5-2",
};

export type CodeModeModelResult = { ok: true; model: string | undefined } | { ok: false; message: string };

/**
 * `187`: Code Mode needs a full model id (an alias may resolve to an older model that lacks it). A full
 * `claude-...` id passes through; a family alias (`opus`, `sonnet`, `haiku`, `fable`, with an optional
 * `[1m]`) is resolved to the full id; anything else is refused with the fix. No model at all passes
 * through: the account's default is used.
 */
export function resolveCodeModeModel(model: string | undefined): CodeModeModelResult {
  const raw = model?.trim();
  if (!raw) return { ok: true, model: undefined };
  if (/^claude-/i.test(raw)) return { ok: true, model: raw };
  const m = /^([a-z]+)(\[1m\])?$/i.exec(raw);
  const full = m ? CODE_MODE_FULL_IDS[m[1].toLowerCase()] : undefined;
  if (full) return { ok: true, model: `${full}${m?.[2] ?? ""}` };
  return {
    ok: false,
    message:
      `Code Mode needs a full model id, and the worker model "${raw}" is not one (an alias may resolve to an older model without Code Mode). ` +
      `Set \`worker_model\` in .claude/maestro.json to a full id such as ${Object.values(CODE_MODE_FULL_IDS).slice(0, 3).join(", ")}, or turn \`worker_code_mode\` off.`,
  };
}

/**
 * The launch command the spawn list prints for the docker runtime. Run from the main checkout in a
 * herdr pane, like the host command it replaces; the wrapper turns it into the real `docker run`.
 */
export function dockerLaunchCommandFor(name: string, filename: string, model?: string, resume = false): string {
  const rel = path.posix.join(".claude", "maestro-tasks", path.basename(filename));
  const flag = model?.trim() ? ` --model ${shellQuoteAlways(model.trim())}` : "";
  // `188`: `--resume` makes the launcher start `claude --resume <session id>` from the worker's kept transcript.
  return `node ${WORKER_RUNTIME_SCRIPT} run --name ${shellQuoteAlways(name)}${resume ? " --resume" : ""}${flag} ${shellQuoteAlways(rel)}`;
}

// ------------------------------------------------------------------ the kept transcript (`188`)

/** Where a worker's transcript directory is kept on the host, under the home directory. */
export const WORKER_TRANSCRIPTS_REL = path.join(".cache", "maestro", "workers");
/** `216`: relative to the host user's home: the container-only node_modules of each worker. */
export const WORKER_MODULES_REL = path.join(".cache", "maestro", "worker-modules");

/** A directory-safe form of a worker name. */
function safeSegment(value: string): string {
  return value.replace(/[^A-Za-z0-9_.-]/g, "-").replace(/^\.+/, "_") || "_";
}

/**
 * `188`: the host directory holding ONE worker's transcripts: `<home>/.cache/maestro/workers/<project>/<worker>`.
 * It is per project (the project's folder name plus a hash of its path) and per worker, so finishing one
 * worker removes exactly its own directory. It is a plain bind-mounted folder, not a named volume: the
 * cleanup is an `rm` with no docker, it can be listed by hand, and it sits under `.cache` (disposable
 * data), apart from `~/.config/maestro` where the token, approvals and signing key live.
 */
export function workerTranscriptDir(home: string, projectRoot: string, workerName: string): string {
  return path.join(home, WORKER_TRANSCRIPTS_REL, workerProjectSegment(projectRoot), safeSegment(workerName));
}

/**
 * `271`: the `<project>-<hash8>` folder name every per-project host folder uses (the transcripts, the
 * worker-modules, the worker-image lock, the sandbox entries `install` writes): a directory-safe basename
 * plus the first 8 hex of the sha256 of the path. The one place it is built.
 */
export function workerProjectSegment(projectRoot: string): string {
  return `${safeSegment(path.basename(projectRoot))}-${projectLabelFor(projectRoot).slice(0, 8)}`;
}

/** Claude Code's project key for a working directory: every character outside `[A-Za-z0-9]` becomes `-`. */
export function transcriptProjectKey(cwd: string): string {
  return cwd.replace(/[^A-Za-z0-9]/g, "-");
}

/**
 * `188`: where the container's claude keeps the transcripts of a session started in `repoRoot` (the
 * launcher's `-w`). Only this one directory is mounted over the private home: never `~/.claude.json`,
 * the plugins or the settings.
 */
export function containerTranscriptDir(cwd: string): string {
  return `${CONTAINER_HOME}/.claude/projects/${transcriptProjectKey(cwd)}`;
}

/**
 * `292`: where a Docker worker's claude starts (its `-w` and `CLAUDE_PROJECT_DIR`). `task-worktree` is the
 * task's own worktree; `repo-root` is the main checkout, the layout before `292`, kept for a conversation that
 * began there (`run --resume` reads the launch record's `launch_dir`) and for a task with no number, which has
 * no worktree. The container's transcript folder and herdr state file follow this directory.
 */
export type LaunchDir = "task-worktree" | "repo-root";

export function launchCwd(
  repoRoot: string,
  worktreePath: string | null,
  launchDir: LaunchDir = "task-worktree"
): string {
  return launchDir === "task-worktree" && worktreePath ? worktreePath : repoRoot;
}

/** `292`: the launch dir a fresh launch of `taskRel` uses and records: its worktree when the task has a number. */
export function freshLaunchDir(repoRoot: string, taskRel: string): LaunchDir {
  return worktreeMountPath(repoRoot, path.basename(taskRel)) ? "task-worktree" : "repo-root";
}

const SESSION_TRANSCRIPT = /^([A-Za-z0-9][A-Za-z0-9-]{0,127})\.jsonl$/;

/** The session id of the newest `<id>.jsonl` among `files`, or null when there is none. */
export function latestTranscriptSession(files: ReadonlyArray<{ name: string; mtimeMs: number }>): string | null {
  let best: { id: string; mtimeMs: number } | null = null;
  for (const f of files) {
    const m = SESSION_TRANSCRIPT.exec(f.name);
    if (m && (!best || f.mtimeMs > best.mtimeMs)) best = { id: m[1] as string, mtimeMs: f.mtimeMs };
  }
  return best ? best.id : null;
}

/** The session id to resume for a worker, from its kept transcript directory; null when none exists. */
export function resumableSession(transcriptDir: string): string | null {
  try {
    const files = fs
      .readdirSync(transcriptDir)
      .map((name) => ({ name, mtimeMs: fs.statSync(path.join(transcriptDir, name)).mtimeMs }));
    return latestTranscriptSession(files);
  } catch {
    return null;
  }
}

/** `264`: the file beside a kept conversation that records the Code Mode it was started with. */
export const CODE_MODE_FILE = "maestro-code-mode";

/** `264`: save the Code Mode a NEW conversation is started with, next to its transcripts. Best effort. */
export function saveConversationCodeMode(transcriptDir: string, codeMode: boolean): void {
  try {
    fs.mkdirSync(transcriptDir, { recursive: true, mode: 0o700 });
    fs.writeFileSync(path.join(transcriptDir, CODE_MODE_FILE), codeMode ? "on\n" : "off\n");
  } catch {
    // a resume then falls back to the worker record
  }
}

/** `264`: the Code Mode saved beside a kept conversation, or null for one kept before it was saved. */
export function readConversationCodeMode(transcriptDir: string): boolean | null {
  try {
    const v = fs.readFileSync(path.join(transcriptDir, CODE_MODE_FILE), "utf8").trim();
    return v === "on" ? true : v === "off" ? false : null;
  } catch {
    return null;
  }
}

export type ResumeCodeModeSource = "the kept conversation" | "the epic worker record" | "maestro.json";

/**
 * `264`: the Code Mode a resume uses and where it came from. The conversation's own saved value wins,
 * then the epic worker record, then the project's current setting (conversations kept before this).
 */
export function resolveResumeCodeMode(
  saved: boolean | null,
  recorded: boolean | null,
  configured: boolean
): { codeMode: boolean; source: ResumeCodeModeSource } {
  if (saved !== null) return { codeMode: saved, source: "the kept conversation" };
  if (recorded !== null) return { codeMode: recorded, source: "the epic worker record" };
  return { codeMode: configured, source: "maestro.json" };
}

/**
 * `188`: remove a worker's kept transcript directory (finished-worker cleanup). Returns whether
 * something was removed. Only the one worker's directory, derived from the names, is ever touched.
 */
export function removeWorkerTranscripts(home: string, projectRoot: string, workerName: string): boolean {
  const dir = workerTranscriptDir(home, projectRoot, workerName);
  if (!fs.existsSync(dir)) return false;
  fs.rmSync(dir, { recursive: true, force: true });
  return true;
}

// -------------------------------------------------------------------- the settings filters

function isJsonObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/**
 * `186`: `settings` without `permissions.blockReadsOutsideWorkingDirectories`, or null when it does
 * not carry that key. Claude Code honors a `true` from ANY settings scope, so no `--settings`, user
 * or managed value can turn it off: the key has to be absent from every file the container reads.
 */
function withoutReadBlock(settings: Record<string, unknown>): Record<string, unknown> | null {
  const permissions = settings.permissions;
  if (!isJsonObject(permissions) || !("blockReadsOutsideWorkingDirectories" in permissions)) return null;
  const { blockReadsOutsideWorkingDirectories: _block, ...kept } = permissions;
  return { ...settings, permissions: kept };
}

function settingsText(settings: Record<string, unknown>): string {
  return `${JSON.stringify(settings, null, 2)}\n`;
}

/**
 * `settings.local.json` with its `hooks` section and its read block (`186`) removed and everything
 * else kept. Throws on text that is not a JSON object, so the launcher stops instead of mounting a
 * broken file.
 */
export function filterSettingsLocal(text: string): string {
  const parsed: unknown = JSON.parse(text);
  if (!isJsonObject(parsed)) throw new Error("settings.local.json is not a JSON object");
  const { hooks: _hooks, ...rest } = parsed;
  return settingsText(withoutReadBlock(rest) ?? rest);
}

/**
 * `186`: the container's copy of the project's `settings.json` (hooks kept) when it sets the read
 * block, else null: the original is then mounted as it is, also when it is not valid JSON.
 */
export function liftReadBlock(text: string): string | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  const lifted = isJsonObject(parsed) ? withoutReadBlock(parsed) : null;
  return lifted ? settingsText(lifted) : null;
}

const MAESTRO_HOOK_SCRIPTS: ReadonlySet<string> = new Set(HOOK_REGISTRATIONS.map((r) => r.script));

/**
 * `290`: the container's copy of the project's `settings.json`: without the read block (`186`) and without
 * Maestro's own hook registrations, whose `git rev-parse` form would resolve to the writable task worktree's
 * `.claude/scripts` from the worker's cwd. The container registers them by absolute read-only path instead
 * (`containerSettingsOverride`). The project's other hooks are kept. Null when neither changes anything,
 * and when the text is not a JSON object: the original is then mounted as it is.
 */
export function containerSettingsCopy(text: string): string | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isJsonObject(parsed)) return null;
  const copy = structuredClone(withoutReadBlock(parsed) ?? parsed) as Settings;
  const removed = removeHooksWhere(copy, (command) => scriptNameIn(command, MAESTRO_HOOK_SCRIPTS));
  return removed.length > 0 || withoutReadBlock(parsed) ? settingsText(copy as Record<string, unknown>) : null;
}

/**
 * `290`: Maestro's hooks for a container session, each run by ABSOLUTE path from the main checkout's
 * `.claude/scripts`, which the container mounts read-only (`READONLY_PATHS`). The image's plugin folder is
 * writable by the worker, so its copies stand down there (`MAESTRO_WORKER_HOOKS=project`).
 */
export function containerProjectHooks(repoRoot: string): Record<string, unknown[]> {
  const hooks: Record<string, unknown[]> = {};
  for (const reg of HOOK_REGISTRATIONS) {
    const script = path.posix.join(repoRoot, ".claude", "scripts", reg.script);
    (hooks[reg.event] ??= []).push({
      matcher: reg.matcher,
      hooks: [{ type: "command", command: `node ${shellQuoteAlways(script)}` }],
    });
  }
  return hooks;
}

/** The image's managed-settings path, where Claude Code reads the one settings scope a project cannot override. */
export const CONTAINER_MANAGED_SETTINGS = MANAGED_SETTINGS_PATH;

/**
 * `292`: the managed settings of ONE launch: the image's baked {@link managedSettingsJson} (the secret-file deny
 * rules, sandbox off) plus Maestro's hooks by absolute path under the main checkout's read-only
 * `.claude/scripts`. The container's claude now starts in the task worktree, a writable copy of the project, so
 * the hooks cannot be found by a relative path there; and a settings file a project owns cannot lift a managed
 * hook (a project's `disableAllHooks` leaves managed hooks running, probed on the real worker image). Written
 * once by the launcher outside the repository and mounted read-only over the image's file.
 */
export function launchManagedSettingsJson(
  repoRoot: string,
  env: Record<string, string> = {},
  projectHooks = true
): string {
  const base = JSON.parse(managedSettingsJson()) as Record<string, unknown>;
  const baseEnv = isJsonObject(base.env) ? base.env : {};
  const out: Record<string, unknown> = { ...base };
  if (projectHooks) out.hooks = containerProjectHooks(repoRoot);
  if (Object.keys(env).length) out.env = { ...baseEnv, ...env };
  return `${JSON.stringify(out, null, 2)}\n`;
}

/**
 * `292`: the guard-relevant variables of ONE launch, to pin in the managed settings `env`. A worker may edit
 * `env` in its tracked worktree `settings.json`; managed settings win over project settings, so a variable
 * pinned there keeps the launch's value for the hooks (`maestro-secret-guard.js` acts only when
 * `MAESTRO_WORKER_RUNTIME=docker`). Read off the real `docker run` argument list, limited to names the launcher
 * itself sets (`launcherEnvNames`) in the `MAESTRO_*`, `GIT_*` and `CLAUDE_GUARDRAILS` families, so a variable
 * added to the builder is pinned with no list to keep. Never a name passed without a value (the token).
 */
export function launchEnvPins(args: string[], tag: string): Record<string, string> {
  const known = new Set(launcherEnvNames().filter((n) => /^(MAESTRO_|GIT_|CLAUDE_GUARDRAILS$)/.test(n)));
  const pins: Record<string, string> = {};
  const end = args.indexOf(tag);
  for (let i = 0; i < (end < 0 ? args.length : end); i += 1) {
    if (args[i] !== "-e" || i + 1 >= args.length) continue;
    const eq = args[i + 1]!.indexOf("=");
    if (eq <= 0) continue;
    const name = args[i + 1]!.slice(0, eq);
    if (known.has(name)) pins[name] = args[i + 1]!.slice(eq + 1);
  }
  return pins;
}

/**
 * `292`: what the launcher does with the worktree's `.claude/settings.json`, the file the worker's claude reads
 * as its project settings now that it starts in the worktree.
 * - TRACKED (the usual install): the file is the worker's to edit and the launcher cannot mount over it (a
 *   mount would show as a change in `git status` and break a rebase). `permissions.blockReadsOutsideWorkingDirectories`
 *   there cannot be lifted by any override (`186`), so the launch REFUSES, naming the two places the key may live.
 * - UNTRACKED (an ignored-mode install, `222`): the file is a git-ignored copy, so the launcher mounts the
 *   container copy (`containerSettingsCopy` with project hooks, else `liftReadBlock`) over it, as it does for main's.
 * Returns `refusal` or `copy` (null: leave the file as it is).
 */
export function worktreeSettingsPlan(
  text: string | null,
  tracked: boolean,
  projectHooks: boolean
): { refusal: string | null; copy: string | null } {
  if (text === null) return { refusal: null, copy: null };
  if (tracked) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      return { refusal: null, copy: null };
    }
    if (isJsonObject(parsed) && withoutReadBlock(parsed))
      return {
        refusal:
          "the task worktree's tracked .claude/settings.json sets permissions.blockReadsOutsideWorkingDirectories. " +
          "A Docker worker's claude starts in that worktree, and no launch setting can turn the block off, so it would be unable to read the main checkout's files. " +
          "Move the key to .claude/settings.local.json (git-ignored; the launcher mounts a copy without it) or to your user settings, commit the change, and launch again.",
        copy: null,
      };
    return { refusal: null, copy: null };
  }
  return { refusal: null, copy: projectHooks ? containerSettingsCopy(text) : liftReadBlock(text) };
}

// ---------------------------------------------------------------------------------- mounts

export interface Mount {
  source: string;
  target: string;
  readonly: boolean;
}

export interface MountInput {
  repoRoot: string;
  /** The task's sibling worktree path, or null when the task number is unknown. */
  worktreePath: string | null;
  /** Host path of the filtered copy of settings.local.json, when the real file exists. */
  filteredSettingsLocal: string | null;
  /** `186`: host path of settings.json without its read block, only when the real file sets it. */
  filteredSettings?: string | null;
  /** Whether a path exists on the host: a missing source would be created root-owned by docker. */
  exists: (p: string) => boolean;
  /**
   * `177`: the host's approvals directory, given only when `manager_approval` is on. It is mounted
   * read-only at `CONTAINER_APPROVALS_DIR`; it lies outside the repository.
   */
  approvalsDir?: string | null;
  /**
   * `188`: the host directory kept for this worker's transcripts, mounted writable at the container's
   * transcript path. Nothing else of `~/.claude` persists.
   */
  transcriptDir?: string | null;
  /** `191`: the default branch's name; its loose ref file is mounted read-only when it exists. */
  defaultBranch?: string | null;
  /**
   * `216`: container-only dependencies. `hostDir` is a folder outside the repository (owned by the
   * host user) whose subfolders are mounted over each `<dirs>/node_modules` of the task worktree, so the
   * container installs and runs its own Linux packages while the host's node_modules stays untouched.
   * `dirs` are worktree-relative package folders (`.` is the root). Needs `worktreePath`.
   */
  modules?: { hostDir: string; dirs: string[] } | null;
  /** `281`: the worker's own `.git/worktrees/<name>` on the host (`worktreeAdminDir`), or null while its worktree does not exist. */
  worktreeAdmin?: string | null;
  /** `281`: true only for a launcher-run step that runs no agent (prepare, install); it may keep `.git/worktrees` writable while the own entry does not exist. */
  agentFree?: boolean;
  /** `216`: the named docker volume holding the pnpm store, mounted at `CONTAINER_PNPM_STORE`. */
  pnpmStoreVolume?: string | null;
  /**
   * `292`: where the claude starts; the transcript mount's container path follows it
   * (`containerTranscriptDir(launchCwd(...))`). Default `task-worktree`.
   */
  launchDir?: LaunchDir;
  /**
   * `292`: host path of this launch's managed settings (`launchManagedSettingsJson`), mounted read-only
   * over `CONTAINER_MANAGED_SETTINGS`. A single-file bind is acceptable here: the launcher writes the file
   * once into its own temp folder and never replaces it by rename while the container runs. Agent container only.
   */
  managedSettings?: string | null;
  /**
   * `292`: host path of an untracked task worktree's container settings.json copy (ignored-mode install,
   * `worktreeSettingsPlan`), mounted read-only over the worktree's own `.claude/settings.json`.
   */
  worktreeSettings?: string | null;
  /**
   * `285`: the host credentials folder (`worker_credentials.dir`, already checked by `checkWorkerSecrets`),
   * mounted read-only as a whole directory at `CONTAINER_CREDENTIALS_DIR`. Only the agent's container gets it.
   */
  credentialsDir?: string | null;
}

/**
 * Every bind mount of a worker, in order: the repo (read-only, `256`), the writable shared folders, the read-only paths over it (only those that
 * exist; `.claude/settings.local.json` comes from the filtered copy, and so does
 * `.claude/settings.json` when one is given), the writable git directories, then the task worktree at
 * its own path. The herdr socket is never mounted.
 */
export function workerMounts(input: MountInput): Mount[] {
  const { repoRoot } = input;
  // `256`: the repository root is read-only; the shared folders and the worktree are laid back writable.
  const mounts: Mount[] = [{ source: repoRoot, target: repoRoot, readonly: true }];
  for (const rel of SHARED_WRITABLE_DIRS) {
    const target = path.join(repoRoot, rel);
    if (input.exists(target)) mounts.push({ source: target, target, readonly: false });
  }
  for (const rel of READONLY_PATHS) {
    const target = path.join(repoRoot, rel);
    if (rel === ".claude/settings.local.json") {
      if (input.filteredSettingsLocal) mounts.push({ source: input.filteredSettingsLocal, target, readonly: true });
      continue;
    }
    const copy = rel === ".claude/settings.json" ? input.filteredSettings : null;
    if (input.exists(target)) mounts.push({ source: copy || target, target, readonly: true });
  }
  for (const rel of GIT_WRITABLE_PATHS) {
    const target = path.join(repoRoot, rel);
    if (input.exists(target)) mounts.push({ source: target, target, readonly: false });
  }
  // `281`: the worktrees directory read-only, then the worker's own entry writable over it (a later mount wins).
  const worktrees = path.join(repoRoot, WORKTREES_ADMIN_PATH);
  const own = input.worktreeAdmin;
  if (input.exists(worktrees)) {
    const ownInside = !!own && path.dirname(own) === worktrees && input.exists(own);
    if (!ownInside && !input.agentFree)
      throw new Error(
        `the worker's worktree registration (${path.join(worktrees, "<name>")}) does not exist, so the agent container cannot be given a read-only .git/worktrees with its own entry: create the worktree in an agent-free step first`
      );
    mounts.push({ source: worktrees, target: worktrees, readonly: ownInside });
    if (ownInside) mounts.push({ source: own as string, target: own as string, readonly: false });
  }
  // `191`: files read-only over the writable refs directory (after it: a later mount wins).
  const branch = input.defaultBranch?.trim();
  const refFiles: string[] = [...REF_GUARD_READONLY_PATHS];
  if (branch && !branch.split("/").some((s) => s === "" || s === "." || s === ".."))
    refFiles.push(`.git/refs/heads/${branch}`);
  for (const rel of refFiles) {
    const target = path.join(repoRoot, rel);
    if (input.exists(target)) mounts.push({ source: target, target, readonly: true });
  }
  if (input.worktreePath) mounts.push({ source: input.worktreePath, target: input.worktreePath, readonly: false });
  // `292`: the worktree is the claude's project, so its git-ignored settings.local.json is the filtered copy (no
  // hooks, no read block) and, in an ignored-mode install, so is its untracked settings.json. Only files that
  // exist (docker would create a missing source root-owned), never in a launcher step that runs no agent (there
  // the worktree is an empty mount point), and never over a TRACKED file (git status and a rebase would break).
  if (input.worktreePath && !input.agentFree && input.launchDir !== "repo-root") {
    const wtLocal = path.join(input.worktreePath, ".claude", "settings.local.json");
    if (input.filteredSettingsLocal && input.exists(wtLocal))
      mounts.push({ source: input.filteredSettingsLocal, target: wtLocal, readonly: true });
    const wtSettings = path.join(input.worktreePath, ".claude", "settings.json");
    if (input.worktreeSettings && input.exists(wtSettings))
      mounts.push({ source: input.worktreeSettings, target: wtSettings, readonly: true });
  }
  if (input.managedSettings && !input.agentFree)
    mounts.push({ source: input.managedSettings, target: CONTAINER_MANAGED_SETTINGS, readonly: true });
  if (input.approvalsDir) mounts.push({ source: input.approvalsDir, target: CONTAINER_APPROVALS_DIR, readonly: true });
  if (input.transcriptDir)
    mounts.push({
      source: input.transcriptDir,
      target: containerTranscriptDir(launchCwd(repoRoot, input.worktreePath, input.launchDir)),
      readonly: false,
    });
  // `216`: after the worktree mount, so each lands over the host's own node_modules (a later mount wins).
  if (input.worktreePath && input.modules)
    for (const m of moduleMounts(input.worktreePath, input.modules.hostDir, input.modules.dirs)) mounts.push(m);
  if (input.pnpmStoreVolume)
    mounts.push({ source: input.pnpmStoreVolume, target: CONTAINER_PNPM_STORE, readonly: false });
  // `285`: a whole folder, never single files, so a credential the host replaces by rename stays visible.
  if (input.credentialsDir)
    mounts.push({ source: input.credentialsDir, target: CONTAINER_CREDENTIALS_DIR, readonly: true });
  return mounts;
}

/** `216`: the host folder name for the container-only node_modules of package folder `rel`. */
export function moduleFolderName(rel: string): string {
  return rel === "." || rel === "" ? "root" : safeSegment(rel.split(/[\\/]+/).join("__"));
}

/** `216`: one writable mount per package folder, laid over `<worktree>/<rel>/node_modules`. */
export function moduleMounts(worktreePath: string, hostDir: string, dirs: string[]): Mount[] {
  return dirs.map((rel) => ({
    source: path.join(hostDir, moduleFolderName(rel)),
    target: path.join(worktreePath, rel, "node_modules"),
    readonly: false,
  }));
}

/**
 * `216`: the host folder holding ONE worker's container-only node_modules:
 * `<home>/.cache/maestro/worker-modules/<project>/<worker>`. A plain folder like the transcripts (`188`):
 * owned by the host user, so the non-root container user can write it, and removed with the worker.
 */
export function workerModulesDir(home: string, projectRoot: string, workerName: string): string {
  return path.join(home, WORKER_MODULES_REL, workerProjectSegment(projectRoot), safeSegment(workerName));
}

/** `216`: remove a finished worker's container-only node_modules. Returns whether something was removed. */
export function removeWorkerModules(home: string, projectRoot: string, workerName: string): boolean {
  const dir = workerModulesDir(home, projectRoot, workerName);
  if (!fs.existsSync(dir)) return false;
  fs.rmSync(dir, { recursive: true, force: true });
  return true;
}

/** `282`: the file inside a worker's modules folder that names the task the worker was launched for. */
export const WORKER_MODULES_TASK_FILE = ".maestro-task";

/**
 * `282`: note, in the worker's modules folder, which task it was launched for. A task outside every epic
 * leaves no worker record, so `finish-worker` can never name the folder; landing finds it by this mark.
 */
export function recordWorkerModulesTask(dir: string, task: string): void {
  fs.writeFileSync(path.join(dir, WORKER_MODULES_TASK_FILE), `${path.basename(task)}\n`);
}

/**
 * `282`: remove the modules folder of every worker launched for `task` (by its mark), through
 * `removeWorkerModules`, the one removal. Returns the worker folder names removed.
 */
export function removeTaskWorkerModules(home: string, projectRoot: string, task: string): string[] {
  const projectDir = path.dirname(workerModulesDir(home, projectRoot, "x"));
  let names: string[];
  try {
    names = fs
      .readdirSync(projectDir, { withFileTypes: true })
      .filter((e) => e.isDirectory())
      .map((e) => e.name);
  } catch {
    return [];
  }
  const removed: string[] = [];
  for (const name of names) {
    let mark = "";
    try {
      mark = fs.readFileSync(path.join(projectDir, name, WORKER_MODULES_TASK_FILE), "utf8").trim();
    } catch {
      continue;
    }
    if (mark === path.basename(task) && removeWorkerModules(home, projectRoot, name)) removed.push(name);
  }
  return removed;
}

/** `216`: the named volume of a project's pnpm store; one per project, shared by its workers. */
export function pnpmStoreVolumeName(projectRoot: string): string {
  return `maestro-pnpm-store-${projectLabelFor(projectRoot).slice(0, 12)}`;
}

function listDirs(dir: string): string[] {
  try {
    return fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((e) => e.isDirectory() && e.name !== "node_modules" && !e.name.startsWith("."))
      .map((e) => e.name);
  } catch {
    return [];
  }
}

function workspacePatterns(root: string): string[] {
  try {
    const text = fs.readFileSync(path.join(root, "pnpm-workspace.yaml"), "utf8");
    const out: string[] = [];
    let inPackages = false;
    for (const line of text.split(/\r?\n/)) {
      if (/^packages\s*:/.test(line)) {
        inPackages = true;
        continue;
      }
      if (inPackages && /^\S/.test(line) && !line.startsWith("#")) inPackages = false;
      const m = inPackages ? /^\s*-\s*["']?([^"'#\s]+)["']?/.exec(line) : null;
      if (m) out.push(m[1]!);
    }
    return out;
  } catch {
    // not a pnpm workspace: fall through to package.json
  }
  const pkg = readJsonSafe(path.join(root, "package.json")) as { workspaces?: unknown } | null;
  const ws = pkg?.workspaces;
  const list = Array.isArray(ws) ? ws : isJsonObject(ws) && Array.isArray(ws.packages) ? ws.packages : [];
  return list.filter((x): x is string => typeof x === "string");
}

function expandPattern(root: string, parts: string[], rel: string, out: Set<string>): void {
  if (!parts.length) {
    if (rel && fs.existsSync(path.join(root, rel, "package.json"))) out.add(rel);
    return;
  }
  const [head, ...rest] = parts;
  if (head === "*" || head === "**") {
    for (const name of listDirs(path.join(root, rel))) {
      const next = rel ? `${rel}/${name}` : name;
      expandPattern(root, rest, next, out);
      if (head === "**" && next.split("/").length < 4) expandPattern(root, parts, next, out);
    }
    return;
  }
  expandPattern(root, rest, rel ? `${rel}/${head}` : head!, out);
}

/**
 * `216`: the folders of a worktree that get their own node_modules: `.` (the root) plus every
 * workspace package (`pnpm-workspace.yaml` `packages`, else package.json `workspaces`; `*` and `**`
 * segments, a `!` pattern excludes, only folders with a package.json). Sorted; empty when the
 * worktree has no package.json.
 */
export function workspaceModuleDirs(root: string): string[] {
  if (!fs.existsSync(path.join(root, "package.json"))) return [];
  const found = new Set<string>();
  const excluded = new Set<string>();
  for (const pattern of workspacePatterns(root)) {
    const negated = pattern.startsWith("!");
    const parts = pattern.replace(/^!/, "").replace(/^\.\//, "").split("/").filter(Boolean);
    expandPattern(root, parts, "", negated ? excluded : found);
  }
  return [".", ...[...found].filter((d) => !excluded.has(d)).sort()];
}

/** `216`: the package manager of a worktree: package.json `packageManager`, else the lockfile, else null. */
export function worktreePackageManager(root: string): "pnpm" | "yarn" | "npm" | null {
  const pkg = readJsonSafe(path.join(root, "package.json")) as Record<string, unknown> | null;
  const pm = parsePackageManager(pkg?.packageManager)?.split("@")[0];
  if (pm === "pnpm" || pm === "yarn" || pm === "npm") return pm;
  if (fs.existsSync(path.join(root, "pnpm-lock.yaml"))) return "pnpm";
  if (fs.existsSync(path.join(root, "yarn.lock"))) return "yarn";
  if (fs.existsSync(path.join(root, "package-lock.json"))) return "npm";
  return null;
}

/** `216`: the in-container install, reproducible from the lockfile; null for a manager with no such command here. */
export function installCommandFor(pm: string | null): string[] | null {
  if (pm === "pnpm")
    return [
      "pnpm",
      "install",
      "--frozen-lockfile",
      "--config.confirmModulesPurge=false",
      "--store-dir",
      CONTAINER_PNPM_STORE,
    ];
  if (pm === "yarn") return ["yarn", "install", "--frozen-lockfile"];
  if (pm === "npm") return ["npm", "ci"];
  return null;
}

/**
 * `329`: the reason a prepare step (`worker-worktree`) printed for a task worktree that is NOT ready, or null
 * when its output has no such line. Every NOT ready line `maestro-task-status.cjs` prints has the form
 * `Maestro tasks: worker worktree for <task> is NOT ready: <why>`; several lines are joined with a space.
 */
export function prepareNotReadyReason(output: string): string | null {
  const reasons = String(output)
    .split(/\r?\n/)
    .map((line) => /^Maestro tasks: worker worktree for .+? is NOT ready: (.+)$/.exec(line.trim())?.[1])
    .filter((why): why is string => !!why);
  return reasons.length ? reasons.join(" ") : null;
}

/**
 * `329`: the launcher's refusal after a prepare step reported its task worktree NOT ready. Nothing is installed
 * and no worker container starts, as the prepare line itself says.
 */
export function prepareRefusalMessage(reason: string): string {
  return `the task worktree's prepare step reported it NOT ready, so the worker was not started (no install, no container): ${reason}`;
}

export interface PrepareArgsInput {
  tag: string;
  name: string;
  /** The task file's name (`216-foo.md`). */
  filename: string;
  repoRoot: string;
  /** The mounts WITHOUT the container-only node_modules: the worktree path is still an empty mount point. */
  mounts: Mount[];
  /** `189`: the host's default-branch commit at launch (see `WORKER_BASE_ENV`). */
  baseCommit?: string;
  /** `281`: false when no install step follows (the worktree is made only so the agent container has its own entry). Default true. */
  installFollows?: boolean;
}

/**
 * `216`: the `docker run` argument list (without `docker`) of the step that runs BEFORE the install:
 * it makes the task worktree inside the container, exactly as the worker's own `worktree` command would
 * (same mounts, same environment), so the checkout exists before the container-only node_modules are
 * mounted over its folders. `git worktree add` refuses a folder that already holds a mount point, which
 * is why the mounts cannot exist while the worktree is made. The worker's own `worktree` command then
 * finds the registered worktree and adopts it.
 */
export function workerPrepareArgs(o: PrepareArgsInput): string[] {
  const args = ["run", "--rm", "--init", "--name", `${containerNameFor(o.name)}-prepare`];
  args.push("-e", `${WORKER_RUNTIME_ENV}=docker`);
  if (o.installFollows !== false) args.push("-e", `${WORKER_INSTALL_FOLLOWS_ENV}=1`);
  args.push(...containerGitConfigArgs()); // `281`
  if (o.baseCommit) args.push("-e", `${WORKER_BASE_ENV}=${o.baseCommit}`);
  const ownBranch = worktreeBranchFor(o.filename);
  if (ownBranch) args.push("-e", `${WORKER_BRANCH_ENV}=${ownBranch}`);
  for (const m of o.mounts) args.push("-v", mountArg(m));
  args.push("-w", o.repoRoot, o.tag, "node", ".claude/scripts/maestro-task-status.cjs", "worker-worktree", o.filename);
  return args;
}

export interface InstallArgsInput {
  tag: string;
  name: string;
  worktreePath: string;
  mounts: Mount[];
  command: string[];
}

/**
 * `216`: the `docker run` argument list (without `docker`) of the install step that runs BEFORE the
 * worker's claude, in the same mounts, so the container-only node_modules and the store are filled.
 * No token: an install needs none.
 */
export function workerInstallArgs(o: InstallArgsInput): string[] {
  const args = ["run", "--rm", "--init", "--name", `${containerNameFor(o.name)}-install`];
  args.push("-e", `${WORKER_RUNTIME_ENV}=docker`, "-e", "CI=true");
  args.push(...containerGitConfigArgs()); // `281`
  if (o.mounts.some((m) => m.target === CONTAINER_PNPM_STORE))
    args.push("-e", `npm_config_store_dir=${CONTAINER_PNPM_STORE}`);
  for (const m of o.mounts) args.push("-v", mountArg(m));
  args.push("-w", o.worktreePath, o.tag, ...o.command);
  return args;
}

export function mountArg(m: Mount): string {
  return `${m.source}:${m.target}${m.readonly ? ":ro" : ""}`;
}

export interface RunArgsInput {
  tag: string;
  name: string;
  /** `.claude/maestro-tasks/<file>.md`, relative to the repo. */
  taskRel: string;
  model?: string;
  repoRoot: string;
  mounts: Mount[];
  gitIdentity?: { name?: string; email?: string };
  /** `189`: the host's default-branch commit at launch (see `WORKER_BASE_ENV`). */
  baseCommit?: string;
  /** `188`: resume this session (`claude --resume <id>`) instead of starting `/maestro <task>`. */
  resumeSessionId?: string;
  /** `187`: start the worker with Code Mode on (`CODE_MODE_ENV=1`); absent or false changes nothing. `model` must already be a full id. */
  codeMode?: boolean;
  /** `285`: the checked host path of `worker_env_file`, passed as `--env-file` (no value in argv). */
  envFile?: string | null;
  /**
   * `285`: the `worker_credentials.env` map as `[name, file]` pairs; each name is set to the file's path
   * under `CONTAINER_CREDENTIALS_DIR`. Used only when `mounts` carries the credentials folder.
   */
  credentialsEnv?: ReadonlyArray<readonly [string, string]>;
  /**
   * `287`: the worker's started compose services: the container joins `network` (where each service answers
   * at its own name), gets `MAESTRO_WORKER_SERVICES` (the names, comma separated) and carries the compose
   * project as a label, so `prune` keeps the services of a worker that still runs. Absent changes nothing.
   */
  services?: { project: string; network: string; names: readonly string[] } | null;
  /** `283`: the host user's status line (`hostStatusLine`), added to the launch-time settings. Absent changes nothing. */
  statusLine?: StatusLineSetting | null;
  /**
   * `290`: register Maestro's hooks by absolute path from the main checkout's read-only `.claude/scripts`
   * (`containerProjectHooks`) and set `MAESTRO_WORKER_HOOKS=project`, so the copies in the image's
   * worker-writable plugin folder stand down. The launcher sets it when the project has those scripts.
   */
  projectHooks?: boolean;
  /** `292`: where the claude starts (`-w`, `CLAUDE_PROJECT_DIR`, the transcript and herdr paths). Default `task-worktree`; a task with no number has no worktree and keeps the repo root. */
  launchDir?: LaunchDir;
}

/**
 * `184`: the `--settings` JSON a containerized claude starts with. The Bash sandbox cannot run in the
 * container, which only sees the image and its mounts, so it is turned off here. `186`: the read
 * block cannot be turned off this way (a `true` in any settings file wins), so the mounted settings
 * copies drop it instead. `292`: `additionalDirectory` is the folder the claude does NOT start in: the main
 * checkout when it starts in the task worktree (so reading it does not prompt), the worktree when it starts in
 * the main checkout. `283`: `statusLine` is the host user's, as it is.
 */
export function containerSettingsOverride(
  additionalDirectory: string | null,
  statusLine: StatusLineSetting | null = null
): string {
  // `217`: the hooks that write the worker's herdr state (inert without MAESTRO_HERDR_STATE_FILE). `292`:
  // Maestro's own hooks are no longer here: they are registered in the launch's managed settings, which a
  // project's settings cannot switch off (`launchManagedSettingsJson`).
  const hooks = { ...herdrHookSettings() } as Record<string, unknown[]>;
  return JSON.stringify({
    ...(additionalDirectory ? { permissions: { additionalDirectories: [additionalDirectory] } } : {}),
    sandbox: { enabled: false },
    hooks,
    ...(statusLine ? { statusLine } : {}),
  });
}

/** `292`: Claude Code's project-directory variable, set to the worktree when the claude starts there. */
export const CLAUDE_PROJECT_DIR_ENV = "CLAUDE_PROJECT_DIR";

export function containerNameFor(name: string): string {
  return `maestro-worker-${name.replace(/[^A-Za-z0-9_.-]/g, "-")}`;
}

/**
 * The `docker run` argument list (without the leading `docker`). The token is passed as a bare
 * `-e CLAUDE_CODE_OAUTH_TOKEN`: docker takes the value from its own environment, so it is in no
 * argv, log or image. The `claude` invocation is the host launch verbatim.
 */
export function workerRunArgs(o: RunArgsInput): string[] {
  // `180`: `--init` puts a reaping init process at pid 1, so orphaned children do not linger as zombies.
  const args = ["run", "-it", "--rm", "--init", "--name", containerNameFor(o.name)];
  args.push("-e", "CLAUDE_CODE_OAUTH_TOKEN", "-e", `${WORKER_RUNTIME_ENV}=docker`);
  // `272`: claude-tools 0.11.4's guardrails hook copy exits 0 on this; the container is the isolation.
  args.push("-e", "CLAUDE_GUARDRAILS=off");
  // `281`: no age-based worktree pruning, so `git gc --auto` cannot delete a sibling's registration.
  args.push(...containerGitConfigArgs());
  // `187`: Code Mode is read from the environment only, so the launcher sets it here.
  if (o.codeMode) args.push("-e", `${CODE_MODE_ENV}=1`);
  // `290`: the plugin copies of Maestro's hooks stand down; the read-only project copies run instead.
  if (o.projectHooks) args.push("-e", `${CONTAINER_HOOKS_ENV}=project`);
  // `177`: the worker reads approval records from the read-only mount, wherever the host keeps them.
  if (o.mounts.some((m) => m.target === CONTAINER_APPROVALS_DIR))
    args.push("-e", `${APPROVALS_DIR_ENV}=${CONTAINER_APPROVALS_DIR}`);
  if (o.baseCommit) args.push("-e", `${WORKER_BASE_ENV}=${o.baseCommit}`);
  // `217`: the state file lives in the already-mounted kept-conversation folder.
  const ownWorktree = worktreeMountPath(o.repoRoot, path.basename(o.taskRel));
  const cwd = launchCwd(o.repoRoot, ownWorktree, o.launchDir);
  const keptDir = containerTranscriptDir(cwd);
  if (o.mounts.some((m) => m.target === keptDir))
    args.push("-e", `${HERDR_STATE_FILE_ENV}=${keptDir}/${HERDR_STATE_FILE_NAME}`);
  // `216`: a later `pnpm install` by the worker reuses the shared store.
  if (o.mounts.some((m) => m.target === CONTAINER_PNPM_STORE))
    args.push("-e", `npm_config_store_dir=${CONTAINER_PNPM_STORE}`);
  // `191`: the one branch the reference-transaction guard lets this worker move.
  const ownBranch = worktreeBranchFor(path.basename(o.taskRel));
  if (ownBranch) args.push("-e", `${WORKER_BRANCH_ENV}=${ownBranch}`);
  // `256`: where a refused write to the read-only main checkout should go instead.
  if (ownWorktree) args.push("-e", `${WORKER_WORKTREE_ENV}=${ownWorktree}`);
  // `292`: a claude started in the worktree has the worktree as its project directory.
  if (cwd !== o.repoRoot) args.push("-e", `${CLAUDE_PROJECT_DIR_ENV}=${cwd}`);
  const id = o.gitIdentity;
  if (id?.name) args.push("-e", `GIT_AUTHOR_NAME=${id.name}`, "-e", `GIT_COMMITTER_NAME=${id.name}`);
  if (id?.email) args.push("-e", `GIT_AUTHOR_EMAIL=${id.email}`, "-e", `GIT_COMMITTER_EMAIL=${id.email}`);
  // `285`: the credentials folder and the variables pointing into it; the env file by path, never by value.
  if (o.mounts.some((m) => m.target === CONTAINER_CREDENTIALS_DIR)) {
    args.push("-e", `${CREDENTIALS_DIR_ENV}=${CONTAINER_CREDENTIALS_DIR}`);
    for (const [name, file] of o.credentialsEnv ?? [])
      args.push("-e", `${name}=${path.posix.join(CONTAINER_CREDENTIALS_DIR, file)}`);
  }
  if (o.envFile) args.push("--env-file", o.envFile);
  // `287`: the worker's own services, reached by name on the maestro-owned network of its compose project.
  if (o.services && o.services.names.length) {
    args.push("--network", o.services.network, "--label", `${SERVICES_PROJECT_LABEL}=${o.services.project}`);
    args.push("-e", `${WORKER_SERVICES_ENV}=${o.services.names.join(",")}`);
  }
  for (const m of o.mounts) args.push("-v", mountArg(m));
  // `184`/`186`: sandbox off and the task worktree readable, for this claude only (a command-line
  // settings override).
  const settings = containerSettingsOverride(cwd === o.repoRoot ? ownWorktree : o.repoRoot, o.statusLine ?? null);
  args.push("-w", cwd, o.tag, "claude");
  // `188`: a resumed session keeps its id, so its worktree pointer and claim match again; the task
  // prompt is not sent twice.
  if (o.resumeSessionId) args.push("--resume", o.resumeSessionId);
  args.push("-n", o.name, "--settings", settings);
  if (o.model?.trim()) args.push("--model", o.model.trim());
  if (!o.resumeSessionId) args.push(`/maestro ${o.taskRel}`);
  return args;
}

/** The worktree path for a task file name (`<repo>-task-NNN`), or null for a name with no number. */
export function worktreeMountPath(repoRoot: string, filename: string): string | null {
  return worktreePathFor(repoRoot, filename);
}

// ------------------------------------------------------------------- worker secrets (`285`)

/** `285`: the fixed container path of the credentials folder, outside the worker's `~/.claude`. */
export const CONTAINER_CREDENTIALS_DIR = "/run/maestro-credentials";
/** `285`: names `CONTAINER_CREDENTIALS_DIR` inside the container when the folder is mounted. */
export const CREDENTIALS_DIR_ENV = "MAESTRO_CREDENTIALS_DIR";
/** `285`: the two `maestro.json` keys, as every refusal names them. */
export const WORKER_ENV_FILE_KEY = "worker_env_file";
export const WORKER_CREDENTIALS_KEY = "worker_credentials";

/** `285`: names a project setting may never set, whatever the launcher does. */
export const RESERVED_ENV_NAMES: readonly string[] = ["HOME", "PATH", "NODE_PATH"];
export const RESERVED_ENV_PREFIXES: readonly string[] = ["ANTHROPIC_", "CLAUDE_"];

const ENV_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
/** A file inside the credentials folder: plain segments, no `..`, never absolute. */
const CREDENTIAL_FILE = /^[\w.@+-]+(?:\/[\w.@+-]+)*$/;
const ENV_FILE_MAX_BYTES = 1024 * 1024;

/** `285`: the names given with `-e` before the image in a `docker run` argument list. */
function envNamesOf(args: string[], tag: string): string[] {
  const out: string[] = [];
  const end = args.indexOf(tag);
  for (let i = 0; i < (end < 0 ? args.length : end); i += 1)
    if (args[i] === "-e" && i + 1 < args.length) out.push(args[i + 1]!.split("=")[0]!);
  return out;
}

/**
 * `285`: every variable name the launcher's own `docker run` argument lists set (the agent, prepare and
 * install steps), read off the real builders with every optional part switched on. A variable added to
 * a builder is reserved without a hand-kept list. Sorted, de-duplicated.
 */
export function launcherEnvNames(): string[] {
  const tag = "maestro-reserved-probe:tag";
  const repoRoot = "/probe/repo";
  const worktreePath = "/probe/repo-task-1";
  const mounts: Mount[] = [
    CONTAINER_APPROVALS_DIR,
    containerTranscriptDir(worktreePath),
    CONTAINER_PNPM_STORE,
    CONTAINER_CREDENTIALS_DIR,
  ].map((target) => ({ source: "/probe/source", target, readonly: true }));
  const names = [
    ...envNamesOf(
      workerRunArgs({
        tag,
        name: "probe",
        taskRel: ".claude/maestro-tasks/1-probe.md",
        repoRoot,
        mounts,
        gitIdentity: { name: "probe", email: "probe" },
        baseCommit: "probe",
        codeMode: true,
        projectHooks: true,
        services: { project: "probe", network: "probe", names: ["probe"] },
      }),
      tag
    ),
    ...envNamesOf(
      workerPrepareArgs({ tag, name: "probe", filename: "1-probe.md", repoRoot, mounts, baseCommit: "probe" }),
      tag
    ),
    ...envNamesOf(workerInstallArgs({ tag, name: "probe", worktreePath, mounts, command: ["true"] }), tag),
  ];
  return [...new Set(names)].sort();
}

/**
 * `285`: why `name` may not come from `worker_env_file` or `worker_credentials.env`, or null when it may.
 * Reserved: ANTHROPIC_*, CLAUDE_*, HOME, PATH, NODE_PATH, every name the launcher sets
 * (`launcherEnvNames`) and the family of each (its first word through the first `_`: MAESTRO_*, GIT_*,
 * npm_*); a launcher name with no `_` (CI) is reserved alone.
 */
export function reservedEnvReason(name: string, launcherNames: readonly string[] = launcherEnvNames()): string | null {
  if (RESERVED_ENV_NAMES.includes(name) || RESERVED_ENV_PREFIXES.some((p) => name.startsWith(p)))
    return `${name} is reserved (ANTHROPIC_*, CLAUDE_*, HOME, PATH and NODE_PATH never come from a project setting)`;
  if (launcherNames.includes(name)) return `${name} is set by the worker launcher itself`;
  for (const own of launcherNames) {
    const cut = own.indexOf("_");
    if (cut > 0 && name.startsWith(own.slice(0, cut + 1)))
      return `${name} is in the ${own.slice(0, cut + 1)}* names the worker launcher sets (such as ${own})`;
  }
  return null;
}

export interface WorkerSecretsSetting {
  /** `worker_env_file` as written (absolute or `~/`), or null. */
  envFile: string | null;
  /** `worker_credentials`: `dir` as written and the variable -> file map, or null. */
  credentials: { dir: string; env: Record<string, string> } | null;
}

export type WorkerSecretsParse = { ok: true; setting: WorkerSecretsSetting } | { ok: false; message: string };

/** `285`: `~/x` under `home`, an absolute path as it is (normalized). */
export function expandSettingPath(value: string, home: string): string {
  return path.normalize(value.startsWith("~/") ? path.join(home, value.slice(2)) : value);
}

function isSettingPath(value: string): boolean {
  return path.isAbsolute(value) || value.startsWith("~/");
}

/**
 * `285`: the reason `p` may not hold secrets, or null: it is the repository or inside it, inside one of
 * `worktrees`, or inside any `<repo>-task-<n>` sibling (a task worktree, registered or not). Symlinks are
 * resolved where the path exists.
 */
export function protectedPathReason(p: string, repoRoot: string, worktrees: readonly string[] = []): string | null {
  const real = realPathOrResolved(p);
  const inside = (root: string) => real === root || real.startsWith(root.endsWith(path.sep) ? root : root + path.sep);
  const repo = realPathOrResolved(repoRoot);
  if (inside(repo)) return `is inside the repository ${repo}`;
  for (const wt of worktrees) {
    const r = realPathOrResolved(wt);
    if (inside(r)) return `is inside the task worktree ${r}`;
  }
  const first = path.relative(path.dirname(repo), real).split(path.sep)[0] ?? "";
  const sibling = `${path.basename(repo)}-task-`;
  if (first.startsWith(sibling) && /^\d+$/.test(first.slice(sibling.length)))
    return `is inside the task worktree ${path.join(path.dirname(repo), first)}`;
  return null;
}

/**
 * `285`: the shape of `worker_env_file` and `worker_credentials` (no file is opened). With `ctx`, a path
 * inside the repository or a task worktree is refused too (by name; nothing need exist). Blank or absent
 * values read as not set. Every message names the setting; none holds a value from any file.
 */
export function parseWorkerSecrets(
  raw: { worker_env_file?: unknown; worker_credentials?: unknown } | null | undefined,
  ctx?: { repoRoot: string; home: string; worktrees?: readonly string[] }
): WorkerSecretsParse {
  const launcherNames = launcherEnvNames();
  const where = (key: string, value: string) => {
    if (!isSettingPath(value)) return `${key} must be an absolute path or start with ~/ (got "${value}")`;
    if (!ctx) return null;
    const why = protectedPathReason(expandSettingPath(value, ctx.home), ctx.repoRoot, ctx.worktrees);
    return why ? `${key} (${value}) ${why}: keep secrets outside the repository and every task worktree` : null;
  };
  let envFile: string | null = null;
  const e = raw?.worker_env_file;
  if (e !== undefined && e !== null && !(typeof e === "string" && e.trim() === "")) {
    if (typeof e !== "string") return { ok: false, message: `${WORKER_ENV_FILE_KEY} must be a path string` };
    const refused = where(WORKER_ENV_FILE_KEY, e.trim());
    if (refused) return { ok: false, message: refused };
    envFile = e.trim();
  }
  let credentials: WorkerSecretsSetting["credentials"] = null;
  const c = raw?.worker_credentials;
  if (c !== undefined && c !== null) {
    if (!isJsonObject(c))
      return {
        ok: false,
        message: `${WORKER_CREDENTIALS_KEY} must be an object: { "dir": "<folder>", "env": { "NAME": "<file>" } }`,
      };
    const dir = typeof c.dir === "string" ? c.dir.trim() : "";
    const envRaw = c.env ?? {};
    if (!isJsonObject(envRaw))
      return {
        ok: false,
        message: `${WORKER_CREDENTIALS_KEY}.env must map variable names to file names in the folder`,
      };
    if (!dir && Object.keys(envRaw).length)
      return {
        ok: false,
        message: `${WORKER_CREDENTIALS_KEY}.env needs ${WORKER_CREDENTIALS_KEY}.dir, the folder its files are in`,
      };
    if (dir) {
      const refused = where(`${WORKER_CREDENTIALS_KEY}.dir`, dir);
      if (refused) return { ok: false, message: refused };
      const env: Record<string, string> = {};
      for (const [name, file] of Object.entries(envRaw)) {
        if (!ENV_NAME.test(name))
          return {
            ok: false,
            message: `${WORKER_CREDENTIALS_KEY}.env: "${name}" is not a variable name (letters, digits and _, not starting with a digit)`,
          };
        const reserved = reservedEnvReason(name, launcherNames);
        if (reserved) return { ok: false, message: `${WORKER_CREDENTIALS_KEY}.env: ${reserved}` };
        if (
          typeof file !== "string" ||
          !CREDENTIAL_FILE.test(file) ||
          file.split("/").some((s) => s === "." || s === "..")
        )
          return {
            ok: false,
            message: `${WORKER_CREDENTIALS_KEY}.env.${name} must be a file name inside the folder (letters, digits, _ . @ + - and /, no ..)`,
          };
        env[name] = file;
      }
      credentials = { dir, env };
    }
  }
  return { ok: true, setting: { envFile, credentials } };
}

export type EnvFileCheck = { ok: true; names: string[] } | { ok: false; line: number; reason: string };

/**
 * `285`: check the text of an env file against what `docker run --env-file` does with it, returning the
 * variable names only. Blank lines and `#` comments are skipped (as docker does). Refused, by line number:
 * an `export ` prefix, a line with no `=` (docker would copy that variable from the launcher's own
 * environment), a malformed name, a quoted value (docker keeps the quotes), a reserved name. No reason
 * ever quotes a value.
 */
export function checkEnvFileText(text: string, launcherNames: readonly string[] = launcherEnvNames()): EnvFileCheck {
  const names: string[] = [];
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]!.replace(/^[ \t]+/, "");
    if (!line || line.startsWith("#")) continue;
    const n = i + 1;
    if (/^export[ \t]/.test(line))
      return {
        ok: false,
        line: n,
        reason: 'starts with "export ", which docker --env-file keeps as part of the name: write NAME=value',
      };
    const eq = line.indexOf("=");
    if (eq < 0)
      return {
        ok: false,
        line: n,
        reason: "has no =: docker would copy that variable from the launcher's own environment: write NAME=value",
      };
    const name = line.slice(0, eq);
    if (!ENV_NAME.test(name))
      return {
        ok: false,
        line: n,
        reason: "does not start with a variable name (letters, digits and _, not starting with a digit) followed by =",
      };
    const first = line.charAt(eq + 1);
    if (first === '"' || first === "'")
      return {
        ok: false,
        line: n,
        reason: `quotes the value of ${name}: docker --env-file keeps the quotes as part of the value; remove them`,
      };
    const reserved = reservedEnvReason(name, launcherNames);
    if (reserved) return { ok: false, line: n, reason: reserved };
    names.push(name);
  }
  return { ok: true, names: [...new Set(names)] };
}

export interface WorkerSecretsContext {
  repoRoot: string;
  home: string;
  /** Every registered worktree of the repository (`git worktree list`), main checkout included or not. */
  worktrees?: readonly string[];
}

export type WorkerSecretsCheck =
  | {
      ok: true;
      /** The host path to pass as `--env-file`, or null. */
      envFile: string | null;
      /** The host folder to mount and the `[name, file]` pairs pointing into it, or null. */
      credentials: { dir: string; env: Array<[string, string]> } | null;
    }
  | { ok: false; message: string };

/**
 * `285`: the one reader of `worker_env_file` and `worker_credentials`, run by the launcher at every launch
 * and every resume, before docker is touched. On a refusal the message names the setting and the reason,
 * ends with "the worker was not started", and never holds a value read from the env file. With neither
 * setting it returns `{ ok: true, envFile: null, credentials: null }` and the run arguments are unchanged.
 */
export function checkWorkerSecrets(
  cfg: { worker_env_file?: unknown; worker_credentials?: unknown } | null | undefined,
  ctx: WorkerSecretsContext
): WorkerSecretsCheck {
  const stop = (message: string): WorkerSecretsCheck => ({
    ok: false,
    message: `${message}; the worker was not started`,
  });
  const parsed = parseWorkerSecrets(cfg, ctx);
  if (!parsed.ok) return stop(parsed.message);
  const launcherNames = launcherEnvNames();
  const { setting } = parsed;
  const statOf = (p: string): fs.Stats | null => {
    try {
      return fs.statSync(p);
    } catch {
      return null;
    }
  };
  let envFile: string | null = null;
  let envNames: string[] = [];
  if (setting.envFile) {
    const p = expandSettingPath(setting.envFile, ctx.home);
    const label = `${WORKER_ENV_FILE_KEY} (${p})`;
    const st = statOf(p);
    if (!st) return stop(`${label} does not exist`);
    if (!st.isFile()) return stop(`${label} is not a regular file`);
    if (st.size > ENV_FILE_MAX_BYTES) return stop(`${label} is larger than 1 MiB`);
    let text: string;
    try {
      text = fs.readFileSync(p, "utf8");
    } catch {
      return stop(`${label} cannot be read`);
    }
    const checked = checkEnvFileText(text, launcherNames);
    if (!checked.ok) return stop(`${label} line ${checked.line} ${checked.reason}`);
    envFile = p;
    envNames = checked.names;
  }
  let credentials: { dir: string; env: Array<[string, string]> } | null = null;
  if (setting.credentials) {
    const dir = expandSettingPath(setting.credentials.dir, ctx.home);
    const label = `${WORKER_CREDENTIALS_KEY}.dir (${dir})`;
    const st = statOf(dir);
    if (!st) return stop(`${label} does not exist`);
    if (!st.isDirectory()) return stop(`${label} is not a directory`);
    const env = Object.entries(setting.credentials.env).sort(([a], [b]) => a.localeCompare(b));
    const both = env.map(([name]) => name).filter((name) => envNames.includes(name));
    if (both.length)
      return stop(
        `${both.join(", ")} set by both ${WORKER_ENV_FILE_KEY} and ${WORKER_CREDENTIALS_KEY}.env: keep each name in one of them`
      );
    credentials = { dir, env };
  }
  return { ok: true, envFile, credentials };
}

// ------------------------------------------------------------------- worker services (`287`)

/** `287`: the `maestro.json` key, as every refusal names it. */
export const WORKER_SERVICES_KEY = "worker_services";
/** `287`: the listed service names, comma separated, in the worker container. */
export const WORKER_SERVICES_ENV = "MAESTRO_WORKER_SERVICES";
/** `287`: the label on a worker container naming its services' compose project (read by `prune`). */
export const SERVICES_PROJECT_LABEL = "maestro.worker.compose-project";
/** `287`: the label on each started service container naming the worker it serves. */
export const SERVICES_WORKER_LABEL = "maestro.worker.name";
/** `287`: the compose label docker compose puts on every container, volume and network of a project. */
export const COMPOSE_PROJECT_LABEL = "com.docker.compose.project";
/** `287`: the key of the maestro-owned network in the generated override. */
export const SERVICES_NETWORK_KEY = "maestro_worker_net";
/** `287`: how long `up --wait` waits for the services to be healthy. */
export const SERVICES_WAIT_SECONDS = 180;
/**
 * `287`: the oldest compose that understands the override: the `!reset` YAML tag (removing the published
 * ports and a fixed network or volume name) arrived in docker compose 2.24.0.
 */
export const COMPOSE_MIN_VERSION: readonly [number, number] = [2, 24];
/** `287`: the compose files compose itself looks for in a project folder, in its order. */
export const COMPOSE_FILE_NAMES = ["compose.yaml", "compose.yml", "docker-compose.yaml", "docker-compose.yml"] as const;
export const COMPOSE_OVERRIDE_NAMES = [
  "compose.override.yaml",
  "compose.override.yml",
  "docker-compose.override.yaml",
  "docker-compose.override.yml",
] as const;

/** A compose service name: letters, digits, `_ . -`, starting with a letter or digit. */
const SERVICE_NAME = /^[A-Za-z0-9][A-Za-z0-9_.-]*$/;

export type WorkerServicesParse = { ok: true; services: string[] } | { ok: false; message: string };

/**
 * `287`: the shape of `worker_services`: a list of compose service names. Absent (undefined or null) and an
 * empty list are "no services". Names are kept in order, de-duplicated. Every refusal names the setting and,
 * where there is one, the entry. Whether each name is a service of the compose file is `checkWorkerServices`.
 */
export function parseWorkerServices(value: unknown): WorkerServicesParse {
  if (value === undefined || value === null) return { ok: true, services: [] };
  const fix = `Fix ${WORKER_SERVICES_KEY} in .claude/maestro.json, for example ["postgres"].`;
  if (!Array.isArray(value))
    return {
      ok: false,
      message: `${WORKER_SERVICES_KEY} must be a list of service names from the compose file. ${fix}`,
    };
  const out: string[] = [];
  for (const n of value as unknown[]) {
    if (typeof n !== "string" || !SERVICE_NAME.test(n))
      return {
        ok: false,
        message: `${WORKER_SERVICES_KEY} entry ${JSON.stringify(n)} is not a compose service name (letters, digits and _ . -, starting with a letter or digit). ${fix}`,
      };
    if (!out.includes(n)) out.push(n);
  }
  return { ok: true, services: out };
}

/** `287`: lowercase letters, digits, `-` and `_` only (compose's project-name characters). */
function composeSafe(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9_-]/g, "-");
}

/**
 * `287`: the start of every services project name of this project: `maestro-svc-<project segment>-`, the
 * segment (`workerProjectSegment`, the folder name plus 8 hex of its path's hash) in compose's characters.
 * `prune` finds this project's service projects by it.
 */
export function servicesProjectPrefix(projectRoot: string): string {
  return `maestro-svc-${composeSafe(workerProjectSegment(projectRoot))}-`;
}

/**
 * `287`: the compose project name of ONE worker's services, the same at start, stop, resume, finish and
 * prune: the prefix, the worker name in compose's characters (at most 40), and 6 hex of the name's hash, so
 * two names that only differ by case or punctuation (`A.b`, `a-b`) never share a project.
 */
export function servicesProjectName(projectRoot: string, workerName: string): string {
  const hash = crypto.createHash("sha256").update(workerName).digest("hex").slice(0, 6);
  return `${servicesProjectPrefix(projectRoot)}${composeSafe(workerName).slice(0, 40)}-${hash}`;
}

/** `287`: the maestro-owned network a worker and its services share. */
export function servicesNetworkName(project: string): string {
  return `${project}-net`;
}

/**
 * `287`: the main checkout's compose file and its standard override, as compose itself would pick them
 * (the first of `COMPOSE_FILE_NAMES`, then the first of `COMPOSE_OVERRIDE_NAMES`), or [] for none. Always
 * the main checkout: a worker can edit files on its branch, and the host runs this file.
 */
export function composeFilesIn(mainRoot: string, exists: (p: string) => boolean = fs.existsSync): string[] {
  const base = COMPOSE_FILE_NAMES.map((n) => path.join(mainRoot, n)).find(exists);
  if (!base) return [];
  const over = COMPOSE_OVERRIDE_NAMES.map((n) => path.join(mainRoot, n)).find(exists);
  return over ? [base, over] : [base];
}

/** `287`: the `docker compose` arguments every project command starts with (without the leading `docker`). */
export function composeBaseArgs(mainRoot: string, project: string, files: readonly string[]): string[] {
  const args = ["compose", "--project-directory", mainRoot, "-p", project];
  for (const f of files) args.push("-f", f);
  return args;
}

/** `287`: reads the compose file as compose resolves it, with no daemon. */
export function composeConfigArgs(mainRoot: string, project: string, files: readonly string[]): string[] {
  return [...composeBaseArgs(mainRoot, project, files), "config", "--format", "json"];
}

/** `287`: starts (or starts again) the listed services and waits until they are healthy (or running). */
export function composeUpArgs(
  mainRoot: string,
  project: string,
  files: readonly string[],
  overrideFile: string,
  services: readonly string[],
  waitSeconds: number = SERVICES_WAIT_SECONDS
): string[] {
  return [
    ...composeBaseArgs(mainRoot, project, [...files, overrideFile]),
    "up",
    "--detach",
    "--wait",
    "--wait-timeout",
    String(waitSeconds),
    ...services,
  ];
}

/**
 * `287`: `docker compose version --short` -> null when it is 2.24 or later, else why not (compose v2 missing,
 * or too old for the override's `!reset`).
 */
export function composeVersionProblem(status: number | null, stdout: string): string | null {
  const text = String(stdout).trim();
  if (status !== 0 || !text)
    return "docker compose v2 is missing (`docker compose version` did not answer): install the Docker Compose plugin";
  const m = /^v?(\d+)\.(\d+)/.exec(text);
  if (!m)
    return `docker compose answered "${text.split("\n")[0]}", not a version: install the Docker Compose v2 plugin`;
  const [major, minor] = [Number(m[1]), Number(m[2])];
  const [needMajor, needMinor] = COMPOSE_MIN_VERSION;
  if (major < needMajor || (major === needMajor && minor < needMinor))
    return `docker compose ${text} is too old: ${WORKER_SERVICES_KEY} needs ${needMajor}.${needMinor} or later (the override removes published ports with !reset)`;
  return null;
}

/** `287`: what the launcher starts for one worker, read off the compose file's resolved config. */
export interface WorkerServicesPlan {
  /** The listed services, in order. */
  services: string[];
  /** The listed services plus everything they depend on: what `up` starts. */
  started: string[];
  /** For each listed service, the networks it already has (keys of the compose file's `networks`). */
  serviceNetworks: Record<string, string[]>;
  /** Every service of the compose file (each gets its published ports removed). */
  allServices: string[];
  /** Networks and volumes with a fixed `name:` that the override makes per project again. */
  fixedNetworks: string[];
  fixedVolumes: string[];
}

export type WorkerServicesCheck = { ok: true; plan: WorkerServicesPlan } | { ok: false; message: string };

/**
 * `287`: checks `worker_services` against the compose file's resolved config (the JSON of
 * `docker compose config --format json`, read with `-p <project>`). Refused, naming the setting and the
 * service: a name that is not a service of the file, a started service (listed, or one a listed service
 * depends on) with `container_name` (it cannot run under two projects at once), a listed service with
 * `network_mode` (it cannot join the worker's network).
 */
export function checkWorkerServices(
  services: readonly string[],
  configJson: string,
  project: string,
  composeFile: string
): WorkerServicesCheck {
  let config: unknown;
  try {
    config = JSON.parse(configJson);
  } catch {
    return { ok: false, message: `${WORKER_SERVICES_KEY}: docker compose config of ${composeFile} is not JSON` };
  }
  const svcRaw = isJsonObject(config) && isJsonObject(config.services) ? config.services : {};
  const all = Object.keys(svcRaw);
  const unknown = services.filter((s) => !all.includes(s));
  if (unknown.length)
    return {
      ok: false,
      message: `${WORKER_SERVICES_KEY}: ${unknown.map((s) => `"${s}"`).join(", ")} ${unknown.length > 1 ? "are not services" : "is not a service"} of ${composeFile} (its services: ${all.join(", ") || "none"})`,
    };
  const svc = (name: string): Record<string, unknown> => {
    const s = svcRaw[name];
    return isJsonObject(s) ? s : {};
  };
  const depsOf = (name: string): string[] => {
    const d = svc(name).depends_on;
    if (Array.isArray(d)) return d.filter((x): x is string => typeof x === "string");
    return isJsonObject(d) ? Object.keys(d) : [];
  };
  const started: string[] = [];
  const neededBy = new Map<string, string>();
  const visit = (name: string, by: string | null) => {
    if (started.includes(name)) return;
    started.push(name);
    if (by) neededBy.set(name, by);
    for (const dep of depsOf(name)) visit(dep, by ?? name);
  };
  for (const s of services) visit(s, null);
  for (const s of started) {
    if (typeof svc(s).container_name === "string") {
      const by = neededBy.get(s);
      return {
        ok: false,
        message: `${WORKER_SERVICES_KEY}: service "${s}"${by ? ` (started because "${by}" depends on it)` : ""} sets container_name "${String(svc(s).container_name)}" in ${composeFile}, so it cannot run once per worker: remove container_name from it`,
      };
    }
  }
  for (const s of services) {
    if (typeof svc(s).network_mode === "string")
      return {
        ok: false,
        message: `${WORKER_SERVICES_KEY}: service "${s}" sets network_mode "${String(svc(s).network_mode)}" in ${composeFile}, so the worker's network cannot reach it`,
      };
  }
  const serviceNetworks: Record<string, string[]> = {};
  for (const s of services) {
    const n = svc(s).networks;
    serviceNetworks[s] = Array.isArray(n)
      ? n.filter((x): x is string => typeof x === "string")
      : isJsonObject(n)
        ? Object.keys(n)
        : ["default"];
  }
  const fixedOf = (key: "networks" | "volumes"): string[] => {
    const top = isJsonObject(config) && isJsonObject(config[key]) ? (config[key] as Record<string, unknown>) : {};
    return Object.entries(top)
      .filter(([k, v]) => {
        if (!isJsonObject(v) || v.external === true) return false;
        return typeof v.name === "string" && v.name !== `${project}_${k}`;
      })
      .map(([k]) => k)
      .filter((k) => k !== SERVICES_NETWORK_KEY);
  };
  return {
    ok: true,
    plan: {
      services: [...services],
      started,
      serviceNetworks,
      allServices: all,
      fixedNetworks: fixedOf("networks"),
      fixedVolumes: fixedOf("volumes"),
    },
  };
}

/** A YAML scalar: JSON's double-quoted strings are valid YAML. */
const yq = (s: string) => JSON.stringify(s);

/**
 * `287`: the override file maestro adds to the main checkout's compose file. It removes every service's
 * published ports (`ports: !reset []`, so two workers never clash on a host port), makes a network or volume
 * with a fixed `name:` per project again (`name: !reset null`; an `external` one is left shared), declares the
 * maestro-owned network, and attaches each listed service to it with its own name as alias (keeping the
 * networks it already has, `default` included). Every started service is labelled with the project's label
 * and the worker's name. Needs compose 2.24+ (`COMPOSE_MIN_VERSION`).
 */
export function servicesOverrideYaml(
  plan: WorkerServicesPlan,
  o: { project: string; projectLabel: string; workerName: string }
): string {
  const lines: string[] = [
    "# Generated by maestro (`287`) for one worker's services; never edited by hand.",
    "services:",
  ];
  for (const s of plan.allServices) {
    lines.push(`  ${yq(s)}:`, "    ports: !reset []");
    if (plan.services.includes(s)) {
      lines.push("    networks:");
      for (const n of plan.serviceNetworks[s] ?? []) lines.push(`      ${yq(n)}: {}`);
      lines.push(`      ${yq(SERVICES_NETWORK_KEY)}:`, `        aliases: [${yq(s)}]`);
    }
    if (plan.started.includes(s)) {
      lines.push("    labels:");
      lines.push(`      ${yq(PROJECT_LABEL)}: ${yq(o.projectLabel)}`);
      lines.push(`      ${yq(SERVICES_WORKER_LABEL)}: ${yq(o.workerName)}`);
    }
  }
  lines.push("networks:");
  for (const n of plan.fixedNetworks) lines.push(`  ${yq(n)}:`, "    name: !reset null");
  lines.push(`  ${yq(SERVICES_NETWORK_KEY)}:`, `    name: ${yq(servicesNetworkName(o.project))}`);
  if (plan.fixedVolumes.length) {
    lines.push("volumes:");
    for (const v of plan.fixedVolumes) lines.push(`  ${yq(v)}:`, "    name: !reset null");
  }
  return `${lines.join("\n")}\n`;
}

/** `287`: the launcher's line saying where the services come from (printed at every start). */
export function servicesOriginNote(services: readonly string[], files: readonly string[]): string {
  return (
    `maestro worker: services ${services.join(", ")} use the main checkout's compose file (${files.join(", ")}) and the files it mounts, ` +
    "so a branch that changes service setup is tested against the main checkout's version until it lands (or test it on the host)"
  );
}

// ------------------------------------------------------------------------------- the token

export type TokenResult = { ok: true; token: string } | { ok: false; message: string };

export function tokenSetupMessage(tokenPath: string): string {
  return [
    `maestro worker: no worker token at ${tokenPath}.`,
    "Create it once, then run again:",
    "  1. In your own terminal run: claude setup-token",
    `  2. Save the token it prints to ${tokenPath} (mkdir -p its folder first)`,
    `  3. chmod 600 ${tokenPath}`,
    "The token is inference-only (no Remote Control), which is fine for workers. It is read at launch",
    "and never printed, logged or baked into an image.",
  ].join("\n");
}

/** Read the token file. The message never contains the token. */
export function readWorkerToken(tokenPath: string): TokenResult {
  let raw: string;
  try {
    raw = fs.readFileSync(tokenPath, "utf8");
  } catch {
    return { ok: false, message: tokenSetupMessage(tokenPath) };
  }
  const token = raw.trim();
  if (!token) return { ok: false, message: tokenSetupMessage(tokenPath) };
  return { ok: true, token };
}

// -------------------------------------------------------------------------- image inputs

export interface PluginPin {
  /** `name@marketplace`. */
  id: string;
  version: string;
  /** Host install path of that exact version. */
  installPath: string;
}

/** A marketplace a pinned plugin comes from: its `known_marketplaces.json` entry and, when present, its host directory. */
export interface MarketplacePin {
  name: string;
  /** The host's entry (source, lastUpdated, installLocation). Non-secret metadata only. */
  entry: Record<string, unknown>;
  /** Host directory to copy into the image, or null when the host has none. */
  dir: string | null;
  /**
   * `339`: a local-directory marketplace the sandbox-exempt build may not copy (its source folder is one a sandboxed
   * session can write): the image gets a marketplace folder made from the protected installed plugin copies
   * instead (`cacheMarketplaceJson`), never from the source folder. `dir` is then null.
   */
  fromCache?: boolean;
}

/**
 * `179`: what the project's own verify command and hooks need in the image, read from the project
 * (package.json, its vitest configs, maestro.json), never hard-coded to one repo.
 */
export interface Toolchain {
  /** package.json `packageManager` with any `+sha` suffix dropped (`pnpm@12.10.1`), or null. */
  packageManager: string | null;
  /** The `playwright` version the project pins, when a vitest config needs a browser. */
  playwright: string | null;
  /** Browsers named by the project's vitest config (`chromium`, `firefox`, `webkit`). */
  browsers: string[];
  /** Extra apt packages the `verify_command` names (`make`). Python3 and jq are always installed. */
  apt: string[];
  /** `216`: the project has a justfile, so its verification (`just verify`) needs `just` in the image. */
  just: boolean;
  /** `262`: extra apt packages from the project's `worker_image.apt`. Absent (not empty) when the project sets none. */
  extraApt?: string[];
  /** `262`: the pinned Rust toolchain from `worker_image.rust`, installed with rustup. Absent when unset. */
  rust?: string;
  /** `273`: extra node majors from `worker_image.node` (sorted, no repeats). Absent when unset. */
  node?: string[];
}

/**
 * `262`: a Debian package name as the image's `apt-get install` line takes it: lowercase letters, digits and
 * `+ - .`, at least two characters, starting with a letter or digit. Nothing else (no space, quote, `$`,
 * `=`, `/`) so an apt entry can never add Dockerfile text.
 *
 * `286` reverses `262`'s wider rule that no setting can ever add Dockerfile text: `worker_image.dockerfile`
 * names a committed file of Dockerfile instructions that is placed in the image. Justification: the fragment is
 * a committed, reviewed project file (not a value typed into a form or a prompt), and it runs only inside the
 * image build, as root before maestro creates the worker user, never in the worker's session. Everything that
 * protects the session (the user, the managed settings with the secret deny rules, the herdr and plugin
 * copies, the final USER) is laid down after it, and `checkDockerfileFragment` limits it to RUN, ENV, ARG and
 * `COPY --from=<image>` with the session's own variables reserved. The apt names, Rust version and node majors
 * stay plain values, checked here.
 */
const APT_NAME = /^[a-z0-9][a-z0-9+.-]+$/;
/** `262`: an exact Rust release (`1.80.0`): rustup installs that toolchain and no other. */
const RUST_VERSION = /^\d+\.\d+\.\d+$/;

/** `273`: an extra node major version: digits only, 2 or 3 of them, no leading zero ("20", "24"). */
const NODE_MAJOR = /^[1-9]\d{1,2}$/;

export interface WorkerImageSetting {
  apt: string[];
  rust: string | null;
  /** `273`: extra node majors installed beside the default node. */
  node: string[];
  /** `286`: the repo-relative path of the project's Dockerfile fragment, or null. Its content is checked when read. */
  dockerfile: string | null;
}

export type WorkerImageParse = { ok: true; setting: WorkerImageSetting } | { ok: false; message: string };

/**
 * `262`: the one reader of `worker_image` in `.claude/maestro.json`: `{ "apt": ["jq"], "rust": "1.80.0" }`,
 * both keys optional. Absent (undefined or null) is the empty setting. Anything malformed is refused with the
 * fix, so an invalid entry never reaches a Dockerfile.
 */
export function parseWorkerImage(value: unknown): WorkerImageParse {
  const empty: WorkerImageParse = { ok: true, setting: { apt: [], rust: null, node: [], dockerfile: null } };
  if (value === undefined || value === null) return empty;
  const fix =
    'Fix `worker_image` in .claude/maestro.json, for example { "apt": ["jq"], "rust": "1.80.0", "node": ["20"], "dockerfile": "docker/worker.Dockerfile" }.';
  if (typeof value !== "object" || Array.isArray(value))
    return {
      ok: false,
      message: `worker_image must be an object with optional "apt", "rust", "node" and "dockerfile" keys. ${fix}`,
    };
  const { apt, rust, node, dockerfile, ...rest } = value as Record<string, unknown>;
  const unknownKeys = Object.keys(rest);
  if (unknownKeys.length)
    return { ok: false, message: `worker_image has an unknown key: ${unknownKeys.join(", ")}. ${fix}` };
  const names: string[] = [];
  if (apt !== undefined && apt !== null) {
    if (!Array.isArray(apt))
      return { ok: false, message: `worker_image.apt must be a list of Debian package names. ${fix}` };
    for (const n of apt as unknown[]) {
      if (typeof n !== "string" || !APT_NAME.test(n))
        return {
          ok: false,
          message: `worker_image.apt entry ${JSON.stringify(n)} is not a plain Debian package name (lowercase letters, digits and + - . only, at least two characters). ${fix}`,
        };
      names.push(n);
    }
  }
  let rustVersion: string | null = null;
  if (rust !== undefined && rust !== null) {
    if (typeof rust !== "string" || !RUST_VERSION.test(rust))
      return {
        ok: false,
        message: `worker_image.rust ${JSON.stringify(rust)} is not an exact Rust version such as 1.80.0. ${fix}`,
      };
    rustVersion = rust;
  }
  const majors: string[] = [];
  if (node !== undefined && node !== null) {
    if (!Array.isArray(node))
      return { ok: false, message: `worker_image.node must be a list of node major versions such as ["20"]. ${fix}` };
    for (const n of node as unknown[]) {
      if (typeof n !== "string" || !NODE_MAJOR.test(n))
        return {
          ok: false,
          message: `worker_image.node entry ${JSON.stringify(n)} is not a node major version written as a string of digits such as "20". ${fix}`,
        };
      if (Number(n) === DEFAULT_NODE_MAJOR)
        return {
          ok: false,
          message: `worker_image.node entry "${n}" is already the image's default node. List only the other versions. ${fix}`,
        };
      majors.push(n);
    }
  }
  let fragment: string | null = null;
  if (dockerfile !== undefined && dockerfile !== null) {
    const problem = fragmentPathProblem(dockerfile);
    if (problem)
      return { ok: false, message: `worker_image.dockerfile ${JSON.stringify(dockerfile)} ${problem}. ${fix}` };
    fragment = dockerfile as string;
  }
  return {
    ok: true,
    setting: {
      apt: [...new Set(names)].sort(),
      rust: rustVersion,
      node: [...new Set(majors)].sort((a, b) => Number(a) - Number(b)),
      dockerfile: fragment,
    },
  };
}

/** `262`, `286`: `worker_image` as the /maestro page shows it. `dockerfile` is "" when unset; the page shows it read-only. */
export interface WorkerImageView {
  apt: string[];
  rust: string;
  dockerfile: string;
  invalid?: string;
}

/**
 * `262`, `286`: the page's read of a stored `worker_image` (IPC `data:worker-image`). Never throws: an invalid
 * stored value reads empty with the `parseWorkerImage` message in `invalid`.
 */
export function workerImageView(stored: unknown): WorkerImageView {
  const parsed = parseWorkerImage(stored);
  if (!parsed.ok) return { apt: [], rust: "", dockerfile: "", invalid: parsed.message };
  const { apt, rust, dockerfile } = parsed.setting;
  return { apt, rust: rust ?? "", dockerfile: dockerfile ?? "" };
}

/**
 * `262`, `273`, `286`: the page's save (IPC `project:worker-image:set`). `value` holds only what the page
 * edits (apt, rust), validated with `parseWorkerImage`. The keys the page does not edit, `node` and
 * `dockerfile`, are kept as the file holds them, each re-validated on its own, so a broken apt entry in the
 * file does not cost them. An invalid edit, or a stored node or dockerfile that is itself invalid, refuses
 * with its message and nothing is written.
 */
export function workerImageSave(
  value: { apt?: unknown; rust?: unknown } | null | undefined,
  stored: unknown
):
  | {
      ok: true;
      slice: { apt?: string[]; rust?: string; node?: string[]; dockerfile?: string };
      view: WorkerImageView;
    }
  | { ok: false; message: string } {
  const rust = typeof value?.rust === "string" ? value.rust.trim() : value?.rust;
  const edited = parseWorkerImage({
    ...(value?.apt === undefined ? {} : { apt: value.apt }),
    ...(rust === undefined || rust === "" ? {} : { rust }),
  });
  if (!edited.ok) return edited;
  const held =
    stored !== null && typeof stored === "object" && !Array.isArray(stored) ? (stored as Record<string, unknown>) : {};
  const kept = parseWorkerImage({
    ...(held.node === undefined ? {} : { node: held.node }),
    ...(held.dockerfile === undefined ? {} : { dockerfile: held.dockerfile }),
  });
  if (!kept.ok) return kept;
  const { apt, rust: version } = edited.setting;
  const { node, dockerfile } = kept.setting;
  return {
    ok: true,
    slice: {
      ...(apt.length ? { apt } : {}),
      ...(version ? { rust: version } : {}),
      ...(node.length ? { node } : {}),
      ...(dockerfile ? { dockerfile } : {}),
    },
    view: { apt, rust: version ?? "", dockerfile: dockerfile ?? "" },
  };
}

/**
 * `286`: why a `worker_image.dockerfile` value is not a usable repo-relative file path, or null when it is.
 * The file is read from the main checkout, so the path may not leave it (absolute, `~`, a `..` segment) and
 * may not name a file the image context never takes (`isExcludedPath`: `.env*`, keys, `.git`).
 */
function fragmentPathProblem(p: unknown): string | null {
  if (typeof p !== "string" || p === "") return "must be a non-empty path relative to the repository root";
  if (p.trim() !== p) return "has leading or trailing spaces";
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(p)) return "holds a control character";
  if (/^([/\\~]|[A-Za-z]:)/.test(p)) return "must be relative to the repository root, not absolute";
  const segs = p.split(/[\\/]/);
  if (segs.includes("..")) return "may not leave the repository (a .. segment)";
  if (segs.every((s) => s === "" || s === ".")) return "must name a file";
  if (isExcludedPath(p)) return "names a file that never enters a worker image (a secret or git file)";
  return null;
}

/** `286`: a checked Dockerfile fragment: the instructions as they go into the image, one per line. */
export type FragmentCheck = { ok: true; instructions: string[] } | { ok: false; message: string };

/** `286`: the ENV names a fragment may not set: the worker session's own environment and the tools maestro pins. */
const RESERVED_ENV: ReadonlyArray<{ test: (name: string) => boolean; label: string }> = [
  { test: (n) => n === "HOME", label: "HOME" },
  { test: (n) => n === "NODE_PATH", label: "NODE_PATH" },
  { test: (n) => n.startsWith("CLAUDE_"), label: "CLAUDE_*" },
  { test: (n) => n.startsWith("ANTHROPIC_"), label: "ANTHROPIC_*" },
  // npm reads its config variables case-insensitively.
  { test: (n) => n.toLowerCase().startsWith("npm_config_"), label: "npm_config_*" },
  { test: (n) => n.startsWith("COREPACK_"), label: "COREPACK_*" },
];

/** `286`: a PATH value that only prepends absolute folders to the existing PATH (`/opt/x/bin:${PATH}`). */
const PATH_PREPEND = /^\/[^:$\s"'`\\]*(?::\/[^:$\s"'`\\]*)*:(?:\$PATH|\$\{PATH\})$/;

/**
 * Split an instruction's arguments on unquoted whitespace. `text` is the word with quotes and backslash
 * escapes removed; `raw` is the word as written, which is what decides whether Docker expands a variable in it.
 */
function splitWords(text: string): Array<{ text: string; raw: string }> {
  const out: Array<{ text: string; raw: string }> = [];
  let cur = "";
  let raw = "";
  let quote: string | null = null;
  let started = false;
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i]!;
    if (c === "\\" && quote !== "'" && i + 1 < text.length) {
      cur += text[i + 1];
      raw += c + text[i + 1];
      i += 1;
      started = true;
    } else if (quote) {
      if (c === quote) quote = null;
      else cur += c;
      raw += c;
    } else if (c === '"' || c === "'") {
      quote = c;
      raw += c;
      started = true;
    } else if (/\s/.test(c)) {
      if (started) out.push({ text: cur, raw });
      cur = "";
      raw = "";
      started = false;
    } else {
      cur += c;
      raw += c;
      started = true;
    }
  }
  if (started) out.push({ text: cur, raw });
  return out;
}

/**
 * The pairs an ENV instruction's arguments set (`A=1 B="x y"`, or the legacy `A value`): the name with quotes
 * removed, and the value as written (`raw`), so a check can tell `$PATH` from `'$PATH'` or `\$PATH`.
 */
function envPairs(args: string): Array<{ name: string; raw: string }> {
  const first = /^\s*([^\s=]+)(=?)/.exec(args);
  if (!first) return [];
  if (!first[2]) return [{ name: first[1]!, raw: args.slice(first[0].length).trim() }];
  return splitWords(args).map((w) => {
    const eq = w.text.indexOf("=");
    if (eq < 0) return { name: w.text, raw: "" };
    const rawEq = w.raw.indexOf("=");
    return { name: w.text.slice(0, eq), raw: rawEq < 0 ? "" : w.raw.slice(rawEq + 1) };
  });
}

/**
 * `286`: the characters Docker's Dockerfile parser trims as space, which is Go's `unicode.IsSpace`: the ASCII
 * `\t \n \v \f \r` and space, U+0085, U+00A0, and the Unicode Z-category spaces. The parser trims with this
 * set where buildkit calls `trimLeadingWhitespace` (comment and blank-line tests, the first line's indent) and
 * `strings.TrimSpace` (the instruction's text, here a space/tab trim, since nothing else is left). `ODD_SPACE` refuses every character of it other than space and
 * tab, plus JavaScript's `\s` (U+FEFF), which `splitWords` splits on.
 */
const DOCKER_SPACE = "\\t\\n\\v\\f\\r \\u0085\\u00a0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000";
const ODD_SPACE = new RegExp(`(?![ \\t])[${DOCKER_SPACE}\\s]`);
const LEADING_SPACE = new RegExp(`^[${DOCKER_SPACE}]+`);

/**
 * `286`: buildkit's line-continuation rule, copied exactly (moby/buildkit `frontend/dockerfile/parser/parser.go`,
 * `lineContinuationRegex` with the default escape token): `([^\\])\\[ \t]*$|^\\[ \t]*$`. A line continues only
 * when it ends in one backslash, optionally followed by spaces or tabs (not Go's wider space set), that is not
 * itself preceded by a backslash, or when it is only that backslash. `trimContinuationCharacter` replaces the
 * match with `$1`: the backslash and what follows it go, the character before it stays. So `echo a \\` (an
 * escaped backslash) does NOT continue, and neither does `echo a \\\`.
 */
const BUILDKIT_CONTINUATION = /([^\\])\\[ \t]*$|^\\[ \t]*$/;

/** buildkit's `trimContinuationCharacter`: the line without its continuation backslash, and whether it ends there. */
function trimContinuation(line: string): { text: string; end: boolean } {
  if (!BUILDKIT_CONTINUATION.test(line)) return { text: line, end: true };
  return { text: line.replace(BUILDKIT_CONTINUATION, "$1"), end: false };
}

/** buildkit's `isComment` (`^#` after `trimLeadingWhitespace`) and `isEmptyContinuationLine`. */
const isBuildkitComment = (line: string) => line.replace(LEADING_SPACE, "").startsWith("#");
const isBuildkitEmpty = (line: string) => line.replace(LEADING_SPACE, "") === "";

/** One instruction as buildkit's parser reads it: its first line (1-based), its joined text, and whether a continuation was left open at the end of the input. */
interface BuildkitLine {
  start: number;
  text: string;
  open: boolean;
}

/**
 * `286`: split `lines` into instructions the way buildkit's `Parse` loop does (parser.go). A comment line is
 * skipped. A first line loses its leading space (`processLine(..., true)`) and, if it is then empty and does
 * not continue, is skipped as blank. While the line continues, each next line is read as written (no left
 * trim): a comment line or an all-space line is skipped (an "empty continuation line"), any other line has its
 * own continuation backslash removed and is appended with nothing between, so the space before a backslash is
 * all that separates the parts. Input that ends while a line still continues is marked `open`.
 */
function buildkitLines(lines: readonly string[]): BuildkitLine[] {
  const out: BuildkitLine[] = [];
  let i = 0;
  while (i < lines.length) {
    const first = lines[i]!;
    const start = i + 1;
    i += 1;
    if (isBuildkitComment(first)) continue;
    let { text, end } = trimContinuation(first.replace(LEADING_SPACE, ""));
    if (end && text === "") continue;
    while (!end && i < lines.length) {
      const next = lines[i]!;
      i += 1;
      if (isBuildkitComment(next) || isBuildkitEmpty(next)) continue;
      const part = trimContinuation(next);
      text += part.text;
      end = part.end;
    }
    out.push({ start, text, open: !end });
  }
  return out;
}

/** Stands for maestro's own line after the fragment in the whole-fragment check of `checkDockerfileFragment`. */
const NEXT_LINE_SENTINEL = "RUN true";

/**
 * `286`: whether an ENV PATH value, as written, only prepends. Docker expands `$PATH` unquoted or inside double
 * quotes, never inside single quotes or after a backslash, so the value may be wrapped in double quotes at most,
 * and `PATH_PREPEND` already refuses any quote or backslash inside it.
 */
function isPathPrepend(raw: string): boolean {
  const inner = /^"([^"]*)"$/.exec(raw)?.[1] ?? raw;
  return PATH_PREPEND.test(inner);
}

/**
 * `286`: check a `worker_image.dockerfile` fragment (`text`, read from `rel`) and return its instructions as
 * they go into the image, one per line, with backslash-continued lines joined the way Docker joins them and
 * comments and blank lines dropped. What is checked is exactly what is built. Accepted: RUN, ENV, ARG and
 * `COPY --from=<image>`. Refused, naming the setting, the file and the line: every other instruction (FROM
 * would start a new stage and discard maestro's image; USER, WORKDIR, SHELL, ENTRYPOINT, CMD and ONBUILD
 * change what maestro lays down after it), COPY without `--from` and ADD (the build context holds only
 * maestro's own files), a BuildKit heredoc (its body spans lines this per-line check cannot read), an ENV
 * of a reserved name (`RESERVED_ENV`) and a PATH that does more than prepend, and a continuation left open at
 * the end of the file (it would swallow maestro's next line).
 */
export function checkDockerfileFragment(text: string, rel: string): FragmentCheck {
  const where = (line: number) => `worker_image.dockerfile (${rel}) line ${line}`;
  const refuse = (line: number, why: string): FragmentCheck => ({
    ok: false,
    message: `${where(line)}: ${why}. Fix ${rel}: a fragment may hold only RUN, ENV, ARG and COPY --from=<image> instructions.`,
  });
  // Lines split the way Go's bufio.ScanLines plus buildkit's trimNewline split them: on \n, with any \r
  // at the end of a line dropped.
  const lines = text.split("\n").map((l) => l.replace(/\r+$/, ""));
  // Only space and tab may appear inside a line: every other character Docker trims as space (DOCKER_SPACE)
  // or JavaScript reads as \s is refused, so no line holds a character the two could read differently.
  const odd = lines.findIndex((l) => ODD_SPACE.test(l));
  if (odd >= 0) return refuse(odd + 1, "the line holds a whitespace character other than a space or a tab");
  const instructions: string[] = [];
  const starts: number[] = [];
  for (const { start, text: joined, open } of buildkitLines(lines)) {
    // Left open, the continuation would swallow maestro's next line.
    if (open) return refuse(start, "the instruction ends in a backslash with no line after it in the file");
    const m = /^\s*([A-Za-z]+)(?:\s+([\s\S]*))?$/.exec(joined);
    if (!m) return refuse(start, `${JSON.stringify(joined.trim().slice(0, 60))} is not a Dockerfile instruction`);
    const word = m[1]!.toUpperCase();
    const args = (m[2] ?? "").trim();
    // buildkit's heredocsFromLine lexes a line into words (with SkipUnsetEnv and an empty environment, so `$X`,
    // `${X}` and `${X:-<<}` stay as written) and takes any word matching `^(\d*)<<(-?)\s*([^<]*)$` as a heredoc
    // whose body is the following lines: a name may be digits, `.`, `$X`, `{EOF}`, quoted or escaped, and an fd
    // may lead (`2<<1`). This rule is a conservative superset, not a model of that lexer: a run of exactly three
    // `<` (a bash here-string, `<<<`, never a heredoc) is set aside and any word still holding two `<` is
    // refused. It over-refuses (`"<<EOF"` in quotes, two separate `<` in a word) but cannot miss a heredoc.
    if (
      args
        .replace(/<+/g, (run) => (run.length === 3 ? "" : run))
        .split(/[ \t]+/)
        .some((w) => (w.match(/</g)?.length ?? 0) >= 2)
    )
      return refuse(start, "a heredoc (<<WORD) is not accepted; write the commands on one RUN line instead");
    if (word === "RUN" || word === "ARG") {
      if (!args) return refuse(start, `${word} needs arguments`);
    } else if (word === "ENV") {
      const pairs = envPairs(args);
      if (!pairs.length) return refuse(start, "ENV needs a NAME=value");
      for (const { name, raw: value } of pairs) {
        // A name built from a variable (`${X}=1`) could expand to a reserved one, so only plain names pass.
        if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name))
          return refuse(start, `ENV name ${JSON.stringify(name)} is not a plain variable name`);
        if (name === "PATH") {
          if (!isPathPrepend(value))
            return refuse(
              start,
              `ENV PATH may only prepend absolute folders to the existing PATH, such as PATH=/opt/tool/bin:\${PATH}, not ${JSON.stringify(value)}`
            );
          continue;
        }
        const reserved = RESERVED_ENV.find((r) => r.test(name));
        if (reserved)
          return refuse(start, `ENV ${name} is reserved (${reserved.label} belongs to the worker session or maestro)`);
      }
    } else if (word === "COPY") {
      // Docker reads flags only before the first argument that is not one, so `COPY ./x --from=img /dst` is a
      // COPY from the build context: look for --from among the leading flags only. buildkit reads those flags
      // with its own lexer (extractBuilderFlags, where a backslash escapes inside both quote kinds), so rather
      // than model it, every leading flag must be plain: `--name` or `--name=value` with no quote, backslash or
      // whitespace in it, which every lexer reads the same way. A bare `--` may end the flags, which would turn
      // a following --from= into a source, so it is refused outright. The sources and destination after a
      // correct --from come from that image and are not restricted.
      const words = args.split(/[ \t]+/).filter((w) => w !== "");
      const firstArg = words.findIndex((w) => !w.startsWith("--"));
      const flags = words.slice(0, firstArg < 0 ? words.length : firstArg);
      if (flags.includes("--"))
        return refuse(start, "COPY -- is not accepted: write --from=<image> before the sources, with no bare --");
      const unplain = flags.find((w) => !/^--[A-Za-z][A-Za-z0-9-]*(?:=[^"'\\]*)?$/.test(w));
      if (unplain)
        return refuse(
          start,
          `COPY flag ${JSON.stringify(unplain)} is not a plain --name or --name=value (no quote or backslash in a COPY flag)`
        );
      // buildkit takes From from the flag's value and reads the COPY from the build context when it is empty,
      // so exactly one --from is allowed and it must name something. Every spelling (--From, --FROM) counts
      // toward the one, and the one must be lowercase, since buildkit's flag names are case-sensitive.
      const froms = flags.filter((w) => /^--from(?:=|$)/i.test(w));
      if (froms.length > 1)
        return refuse(start, `COPY holds ${froms.length} --from flags; give exactly one --from=<image>`);
      const from = froms[0];
      if (!from?.startsWith("--from=") || from.length === "--from=".length)
        return refuse(
          start,
          "COPY is accepted only as COPY --from=<image> (the build context holds only maestro's own files)"
        );
    } else if (word === "ADD") {
      return refuse(
        start,
        "ADD is not accepted (the build context holds only maestro's own files); use RUN or COPY --from=<image>"
      );
    } else {
      return refuse(
        start,
        word === "FROM" ? "FROM is not accepted (a new stage would discard maestro's image)" : `${word} is not accepted`
      );
    }
    // buildkit's splitCommand trims with strings.TrimSpace; ODD_SPACE has already refused every space other
    // than space and tab, so trimming those two is the same trim.
    instructions.push(joined.replace(/^[ \t]+|[ \t]+$/g, ""));
    starts.push(start);
  }
  // Whole-fragment check: the emitted instructions, one per line and followed by maestro's next line, must
  // read back through buildkit's rule as exactly those instructions plus that line. Nothing Docker would
  // continue into the next line and nothing it would split or drop gets emitted.
  const reread = buildkitLines([...instructions, NEXT_LINE_SENTINEL]);
  const expected = [...instructions, NEXT_LINE_SENTINEL];
  const bad = expected.findIndex((t, k) => reread[k]?.open !== false || reread[k]?.text !== t);
  if (bad >= 0 || reread.length !== expected.length) {
    const k = Math.min(bad >= 0 ? bad : instructions.length - 1, instructions.length - 1);
    return refuse(
      starts[k] ?? 1,
      "Docker would not read this instruction as one line on its own (it ends in a backslash that continues it into the next line)"
    );
  }
  return { ok: true, instructions };
}

/** `286`: a fragment as read from the main checkout: its repo-relative path and its text. */
export interface DockerfileFragment {
  path: string;
  text: string;
}

/**
 * `286`: read and check the fragment `rel` names under `projectRoot` (the host's main checkout). Throws,
 * naming the setting and the path, when the file is missing or unreadable or its content is refused, so the
 * image build or launch stops before docker is touched.
 */
export function readDockerfileFragment(projectRoot: string, rel: string): DockerfileFragment {
  const abs = path.join(projectRoot, rel);
  let text: string;
  try {
    if (!fs.statSync(abs).isFile()) throw new Error("not a file");
    text = fs.readFileSync(abs, "utf8");
  } catch (e) {
    const why = (e as NodeJS.ErrnoException).code === "ENOENT" ? "does not exist" : "cannot be read";
    throw new Error(
      `worker_image.dockerfile names ${rel}, which ${why} at ${abs}. Commit the fragment there or fix worker_image.dockerfile in .claude/maestro.json.`
    );
  }
  const checked = checkDockerfileFragment(text, rel);
  if (!checked.ok) throw new Error(checked.message);
  return { path: rel, text };
}

/** `339`: the given fragment when it is the one `rel` names, else the file read from `projectRoot`. */
function fragmentFor(
  projectRoot: string,
  rel: string,
  given: DockerfileFragment | null | undefined
): DockerfileFragment {
  if (given === undefined) return readDockerfileFragment(projectRoot, rel);
  if (!given || given.path !== rel)
    throw new Error(`worker_image.dockerfile names ${rel}, but no checked fragment of that path was given`);
  return given;
}

export const EMPTY_TOOLCHAIN: Toolchain = {
  packageManager: null,
  playwright: null,
  browsers: [],
  apt: [],
  just: false,
};

/** apt packages for a command word in `verify_command`. */
const VERIFY_APT: Readonly<Record<string, string>> = { make: "make" };
const BROWSERS = ["chromium", "firefox", "webkit"];

/** `name@version` from a package.json `packageManager` value; null for anything else. */
export function parsePackageManager(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const m = /^(npm|pnpm|yarn|bun)@(\d+\.\d+\.\d+[A-Za-z0-9.-]*)(?:\+.*)?$/.exec(value.trim());
  return m ? `${m[1]}@${m[2]}` : null;
}

function pinnedVersion(range: unknown): string | null {
  return typeof range === "string" && /^[\^~]?\d+\.\d+\.\d+[A-Za-z0-9.-]*$/.test(range.trim())
    ? range.trim().replace(/^[\^~]/, "")
    : null;
}

function projectPackageDirs(root: string): string[] {
  const dirs = [root];
  for (const group of ["apps", "packages"]) {
    try {
      for (const e of fs.readdirSync(path.join(root, group), { withFileTypes: true }))
        if (e.isDirectory() && e.name !== "node_modules") dirs.push(path.join(root, group, e.name));
    } catch {
      // no such group
    }
  }
  return dirs;
}

/**
 * The toolchain a project's verify run needs. `verifyCommand` is `verify_command` from maestro.json.
 * Browsers are read from `vitest.config.*`/`vitest.workspace.*` files that use playwright (at the
 * root and one level under `apps/` and `packages/`); the playwright version comes from the
 * package.json beside that config.
 */
export function detectToolchain(projectRoot: string, verifyCommand?: string | null): Toolchain {
  const rootPkg = readJsonSafe(path.join(projectRoot, "package.json")) as Record<string, unknown> | null;
  const packageManager = parsePackageManager(rootPkg?.packageManager);
  let playwright: string | null = null;
  const browsers = new Set<string>();
  for (const dir of projectPackageDirs(projectRoot)) {
    const pkg = readJsonSafe(path.join(dir, "package.json")) as Record<string, Record<string, unknown>> | null;
    const version = pinnedVersion(pkg?.devDependencies?.playwright ?? pkg?.dependencies?.playwright);
    let entries: string[];
    try {
      entries = fs.readdirSync(dir).filter((n) => /^vitest\.(config|workspace)\./.test(n));
    } catch {
      continue;
    }
    for (const n of entries) {
      let text: string;
      try {
        text = fs.readFileSync(path.join(dir, n), "utf8");
      } catch {
        continue;
      }
      if (!/playwright/i.test(text)) continue;
      for (const m of text.matchAll(/browser\s*:\s*["'`](chromium|firefox|webkit)["'`]/g)) browsers.add(m[1]!);
      if (version && !playwright) playwright = version;
    }
  }
  const apt = new Set<string>();
  for (const word of (verifyCommand ?? "").split(/[\s;&|()]+/)) {
    const pkg = VERIFY_APT[word];
    if (pkg) apt.add(pkg);
  }
  const usable = playwright !== null && browsers.size > 0;
  return {
    packageManager,
    playwright: usable ? playwright : null,
    browsers: usable ? BROWSERS.filter((b) => browsers.has(b)) : [],
    apt: [...apt].sort(),
    just: ["justfile", "Justfile", ".justfile"].some((n) => fs.existsSync(path.join(projectRoot, n))),
  };
}

/** `262`: the toolchain with the project's `worker_image` setting added; unchanged when the setting is empty. */
export function withWorkerImage(tc: Toolchain, setting: WorkerImageSetting): Toolchain {
  return {
    ...tc,
    ...(setting.apt.length ? { extraApt: setting.apt } : {}),
    ...(setting.rust ? { rust: setting.rust } : {}),
    ...(setting.node.length ? { node: setting.node } : {}),
  };
}

/** The Dockerfile lines that install the project's package manager at its pinned version. */
export function packageManagerInstall(pm: string | null): string[] {
  if (!pm) return [];
  const [name, version] = pm.split("@");
  if (name === "pnpm" || name === "yarn")
    return [
      "ENV COREPACK_HOME=/usr/local/share/corepack COREPACK_ENABLE_DOWNLOAD_PROMPT=0",
      // `prepare` can cache only a shim (pnpm 12 fetches its native binary on first run), so run the
      // manager once as root at build time to force every download, then make the home writable for
      // the non-root worker in case a later run still wants to write there.
      `RUN corepack enable && corepack prepare ${name}@${version} --activate && ${name} --version && chmod -R a+rwX /usr/local/share/corepack`,
    ];
  return [`RUN npm install -g ${name}@${version} && npm cache clean --force`];
}

export interface ImageSpec {
  projectRoot: string;
  uid: number;
  gid: number;
  claudeVersion: string;
  plugins: PluginPin[];
  /** Metadata for the marketplaces of `plugins`, so they load without an interactive step. */
  marketplaces?: MarketplacePin[];
  /**
   * `176`: the plugin ids enabled at USER scope on the host (`~/.claude/settings.json`). The image
   * enables them in its own user settings, since no project file does.
   */
  userPlugins?: string[];
  npmPackages: Record<string, string>;
  baseImage?: string;
  /** `179`: the project's toolchain (package manager, browsers, extra apt packages). */
  toolchain?: Toolchain;
  /**
   * `286`: the project's `worker_image.dockerfile` fragment, read from the main checkout by `gatherImageSpec`.
   * Absent when the project sets none, which keeps the Dockerfile and the tag as they were before `286`.
   */
  dockerfileFragment?: DockerfileFragment;
}

/** Plugin ids a settings file enables. */
export function enabledPluginIds(settings: unknown): string[] {
  if (!settings || typeof settings !== "object") return [];
  const ep = (settings as { enabledPlugins?: unknown }).enabledPlugins;
  if (!ep || typeof ep !== "object") return [];
  return Object.entries(ep as Record<string, unknown>)
    .filter(([, on]) => on === true)
    .map(([id]) => id);
}

/** `279`: the `maestro.json` key, as every refusal names it. */
export const WORKER_SKIP_PLUGINS_KEY = "worker_skip_plugins";

/** `279`: a plugin id, `name@marketplace`: letters, digits and `_ . -` on each side, each starting with a letter or digit. */
const PLUGIN_ID = /^[A-Za-z0-9][A-Za-z0-9_.-]*@[A-Za-z0-9][A-Za-z0-9_.-]*$/;

/**
 * `279`: a plugin the container's own Claude Code ships (`<name>@builtin`). It has no `installed_plugins.json`
 * entry on the host (seen on a real host: `cc-plugin-tips@builtin` in `enabledPlugins`, absent from
 * installed_plugins.json), so it is never pinned, copied, enabled in the image's user settings or reported missing.
 */
export function isBuiltinPlugin(id: string): boolean {
  return id.endsWith("@builtin");
}

export type WorkerSkipPluginsParse = { ok: true; plugins: string[] } | { ok: false; message: string };

/**
 * `279`: the shape of `worker_skip_plugins`: plugin ids (`name@marketplace`) the Docker worker image leaves
 * out. Absent (undefined or null) and an empty list skip nothing. Ids are kept in order, de-duplicated. The
 * maestro plugin itself (`maestro@<any marketplace>`) is refused: the workflow needs it. An id no settings file
 * enables is accepted here and simply has no effect on the image. Every refusal names the setting.
 */
export function parseWorkerSkipPlugins(value: unknown): WorkerSkipPluginsParse {
  if (value === undefined || value === null) return { ok: true, plugins: [] };
  const fix = `Fix ${WORKER_SKIP_PLUGINS_KEY} in .claude/maestro.json, for example ["my-theme@my-marketplace"].`;
  if (!Array.isArray(value))
    return { ok: false, message: `${WORKER_SKIP_PLUGINS_KEY} must be a list of plugin ids (name@marketplace). ${fix}` };
  const out: string[] = [];
  for (const id of value as unknown[]) {
    if (typeof id !== "string" || !PLUGIN_ID.test(id))
      return {
        ok: false,
        message: `${WORKER_SKIP_PLUGINS_KEY} entry ${JSON.stringify(id)} is not a plugin id written as name@marketplace. ${fix}`,
      };
    if (pluginParts(id).name === "maestro")
      return {
        ok: false,
        message: `${WORKER_SKIP_PLUGINS_KEY} lists ${id}, the maestro plugin the worker's workflow runs on; it cannot be skipped. ${fix}`,
      };
    if (!out.includes(id)) out.push(id);
  }
  return { ok: true, plugins: out };
}

/** `279`: whether the image carries an enabled plugin: never a `@builtin` one, never one the project skips. */
function imageCarries(id: string, skip: readonly string[]): boolean {
  return !isBuiltinPlugin(id) && !skip.includes(id);
}

/**
 * The pin for each plugin id from `installed_plugins.json`, and the ids it has no install for. `279`: a
 * `@builtin` id is in neither list (the container's Claude Code ships it).
 */
export function pinPlugins(ids: string[], installed: unknown): { pins: PluginPin[]; missing: string[] } {
  const table = (installed as { plugins?: Record<string, unknown> } | null)?.plugins ?? {};
  const pins: PluginPin[] = [];
  const missing: string[] = [];
  for (const id of [...new Set(ids)].sort()) {
    if (isBuiltinPlugin(id)) continue;
    const entries = Array.isArray(table[id]) ? (table[id] as Array<Record<string, unknown>>) : [];
    const e = entries.find((x) => x.scope === "user") ?? entries[0];
    if (e && typeof e.version === "string" && typeof e.installPath === "string")
      pins.push({ id, version: e.version, installPath: e.installPath });
    else missing.push(id);
  }
  return { pins, missing };
}

/** `name@version` strings into a map; throws on a form with no version. */
export function parsePackageSpecs(specs: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const s of specs) {
    const at = s.lastIndexOf("@");
    if (at <= 0 || at === s.length - 1) throw new Error(`a package must be name@version, not "${s}"`);
    out[s.slice(0, at)] = s.slice(at + 1);
  }
  return out;
}

const SCAN_EXT = /\.(c|m)?js$/;
const SCAN_MAX_BYTES = 8 * 1024 * 1024;
const SCAN_MAX_DEPTH = 4;

function scanFiles(dir: string, depth: number, out: string[]): void {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const e of entries) {
    if (e.name === "node_modules" || e.name === ".git") continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (depth < SCAN_MAX_DEPTH) scanFiles(p, depth + 1, out);
    } else if (SCAN_EXT.test(e.name)) out.push(p);
  }
}

/**
 * The known hook packages (`KNOWN_HOOK_PACKAGES`) that a hook script under any of `roots` names as a
 * quoted module id. Only `.js`/`.cjs`/`.mjs` files are read, and never this module's own bundle (it
 * names every package in the table).
 */
export function detectHookPackages(roots: string[]): Record<string, string> {
  const files: string[] = [];
  for (const r of roots) scanFiles(r, 0, files);
  const found: Record<string, string> = {};
  for (const f of files) {
    let text: string;
    try {
      if (fs.statSync(f).size > SCAN_MAX_BYTES) continue;
      text = fs.readFileSync(f, "utf8");
    } catch {
      continue;
    }
    if (text.includes("KNOWN_HOOK_PACKAGES")) continue;
    for (const [name, version] of Object.entries(KNOWN_HOOK_PACKAGES)) {
      if (!found[name] && new RegExp(`["'\`]${name}["'\`]`).test(text)) found[name] = version;
    }
  }
  return found;
}

/** The npm packages the hooks need (`detectHookPackages`) plus any the caller names. */
export function hookPackagesFor(roots: string[], extra: Record<string, string> = {}): Record<string, string> {
  return { ...detectHookPackages(roots), ...extra };
}

/**
 * Everything the image depends on, in a canonical order. The tag is a hash of exactly this, so a
 * plugin version bump, a new hook dependency or a Claude Code upgrade changes the tag (rebuild),
 * and an unchanged set reuses the image. Nothing secret is an input.
 */
function toolchainOf(spec: ImageSpec): Toolchain {
  const t = spec.toolchain ?? EMPTY_TOOLCHAIN;
  return {
    ...t,
    browsers: [...t.browsers].sort(),
    apt: [...t.apt].sort(),
    ...(t.extraApt ? { extraApt: [...t.extraApt].sort() } : {}),
    ...(t.node ? { node: [...t.node].sort((a, b) => Number(a) - Number(b)) } : {}),
  };
}

export function imageTagInputs(spec: ImageSpec): Record<string, unknown> {
  return {
    // Bump when the image's layout changes without any other input changing.
    layout: 12,
    // `233`: the managed settings are baked into the image (deny rules for secret files), so a change
    // to them must change the tag. Hashed to keep the label small.
    managedSettings: crypto.createHash("sha256").update(managedSettingsJson()).digest("hex").slice(0, 16),
    toolchain: toolchainOf(spec),
    userPlugins: [...(spec.userPlugins ?? [])].sort(),
    base: spec.baseImage ?? BASE_IMAGE,
    claude: spec.claudeVersion,
    trusted: trustedPaths(spec.projectRoot),
    marketplaces: (spec.marketplaces ?? []).map((m) => `${m.name}=${JSON.stringify(m.entry.source ?? null)}`).sort(),
    uid: spec.uid,
    gid: spec.gid,
    projectRoot: spec.projectRoot,
    plugins: spec.plugins.map((p) => `${p.id}@${p.version}`).sort(),
    npm: Object.entries(spec.npmPackages)
      .map(([n, v]) => `${n}@${v}`)
      .sort(),
    // `286`: the fragment's path and a hash of its bytes, so editing it reports a rebuild like any other
    // worker_image change. Left out entirely without a fragment, so that tag stays what it was.
    ...(spec.dockerfileFragment ? { dockerfile: fragmentTagInput(spec.dockerfileFragment) } : {}),
  };
}

/** `286`: the fragment's tag input: its path and the first 16 hex characters of its bytes' sha256. */
function fragmentTagInput(fragment: DockerfileFragment): string {
  return `${fragment.path} sha256:${crypto.createHash("sha256").update(fragment.text).digest("hex").slice(0, 16)}`;
}

/** `184`: the image label that records the tag inputs at build time (JSON of `imageTagInputs`). */
export const TAG_INPUTS_LABEL = "maestro.worker.inputs";

/** The value of `TAG_INPUTS_LABEL` for a spec. */
export function tagInputsLabelValue(spec: ImageSpec): string {
  return JSON.stringify(imageTagInputs(spec));
}

/** Parse a `TAG_INPUTS_LABEL` value: an object, or null for anything else (absent, blank, malformed). */
export function parseTagInputsLabel(value: unknown): Record<string, unknown> | null {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    const parsed: unknown = JSON.parse(value);
    return parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function briefValue(v: unknown): string {
  const text = typeof v === "string" ? v : (JSON.stringify(v) ?? "none");
  return text.length > 120 ? `${text.slice(0, 117)}...` : text;
}

/**
 * `184`: one line per tag input that differs between an older image's recorded inputs and the
 * current ones. Lists of `name@version` strings (plugins, npm packages) name what left and what
 * arrived; anything else shows `old -> new`. `273`: an object input (the toolchain) is compared field by
 * field as `input.field`, so a change deep inside it is named, never cut off by the length limit.
 * Sorted by input name; empty when nothing differs.
 */
export function diffTagInputs(older: Record<string, unknown>, current: Record<string, unknown>, prefix = ""): string[] {
  const out: string[] = [];
  const isObj = (x: unknown): x is Record<string, unknown> => x !== null && typeof x === "object" && !Array.isArray(x);
  for (const name of [...new Set([...Object.keys(older), ...Object.keys(current)])].sort()) {
    const key = prefix + name;
    const a = older[name];
    const b = current[name];
    if (JSON.stringify(a) === JSON.stringify(b)) continue;
    if ((isObj(a) || isObj(b)) && (isObj(a) || a === undefined) && (isObj(b) || b === undefined)) {
      out.push(...diffTagInputs(isObj(a) ? a : {}, isObj(b) ? b : {}, `${key}.`));
      continue;
    }
    if (Array.isArray(a) && Array.isArray(b) && [...a, ...b].every((x) => typeof x === "string")) {
      const was = new Set(a as string[]);
      const now = new Set(b as string[]);
      const parts = [
        ...[...was].filter((x) => !now.has(x)).map((x) => `-${x}`),
        ...[...now].filter((x) => !was.has(x)).map((x) => `+${x}`),
      ];
      out.push(`${key}: ${briefValue(parts.join(" "))}`);
    } else {
      out.push(`${key}: ${briefValue(a)} -> ${briefValue(b)}`);
    }
  }
  return out;
}

/**
 * `184`: the launcher's refusal for a missing image. With an older labelled image of this project to
 * compare against (`older` = its tag and recorded inputs), it names each input that differs so the
 * user sees why a rebuild is expected; without one, or when nothing differs, the original message. `339`:
 * `buildCommand` is the build line to name (the launcher passes the pinned sandbox-exempt form).
 */
export function missingImageMessage(
  tag: string,
  older: { tag: string; inputs: Record<string, unknown> } | null,
  current: Record<string, unknown>,
  buildCommand = "node .claude/scripts/maestro-worker-runtime.cjs image"
): string {
  const base = `the worker image ${tag} does not exist. Build it first: ${buildCommand}`;
  const diffs = older ? diffTagInputs(older.inputs, current) : [];
  if (!older || !diffs.length) return base;
  return (
    `${base}. This project's older image ${older.tag} was built from different inputs, so a rebuild is expected. ` +
    `Inputs that changed since then: ${diffs.join("; ")}`
  );
}

// ------------------------------------------------------------------------- the image record (`355`)

/**
 * `355`: the file the image build writes in the project's workers cache folder
 * (`~/.cache/maestro/workers/<project>-<hash8>/`, beside `.locks`): the tag and tag inputs of the last image
 * the plugin built or found up to date. The manager's sandbox can read it, where docker is unreachable, so
 * `ready` learns a launch would find no image before it prints the launch lines. A dot name: no worker's
 * transcript folder can carry it (`safeSegment` turns a leading dot into `_`).
 *
 * Known limits: the first `ready` after this landed says the image state is unknown until the next build
 * writes the record; an image removed outside the plugin (`docker rmi`, a Docker Desktop reset, `docker
 * system prune`) leaves the record saying current, and only the launch's own refusal (the `launch-failed`
 * inbox entry) catches it. A sandboxed session can write this folder, so the record is a hint for the
 * manager, never a gate: the launch still asks docker itself.
 */
export const IMAGE_RECORD_FILE = ".image-record.json";

export interface ImageRecord {
  tag: string;
  inputs: Record<string, unknown>;
  at: string;
}

/** `355`: the image record's path for a project. */
export function imageRecordPath(home: string, projectRoot: string): string {
  return path.join(home, WORKER_TRANSCRIPTS_REL, workerProjectSegment(projectRoot), IMAGE_RECORD_FILE);
}

/**
 * `355`: write the record for `spec`'s image. Through a fresh temporary file renamed over the record, so a
 * link planted at the record's path is replaced, never followed (a pinned build runs outside the sandbox).
 */
export function writeImageRecord(
  home: string,
  projectRoot: string,
  spec: ImageSpec,
  at = new Date().toISOString()
): void {
  const file = imageRecordPath(home, projectRoot);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.rmSync(tmp, { force: true });
  const record: ImageRecord = { tag: imageTag(spec), inputs: imageTagInputs(spec), at };
  fs.writeFileSync(tmp, `${JSON.stringify(record)}\n`, { flag: "wx" });
  fs.renameSync(tmp, file);
}

/** `355`: the project's image record, or null when there is none or it cannot be read as one. */
export function readImageRecord(home: string, projectRoot: string): ImageRecord | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(fs.readFileSync(imageRecordPath(home, projectRoot), "utf8"));
  } catch {
    return null;
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) return null;
  const r = parsed as Record<string, unknown>;
  const inputs = r.inputs;
  if (typeof r.tag !== "string" || !r.tag || inputs === null || typeof inputs !== "object" || Array.isArray(inputs))
    return null;
  return { tag: r.tag, inputs: inputs as Record<string, unknown>, at: typeof r.at === "string" ? r.at : "" };
}

/** `355`: remove the project's image record. True when one was there. */
export function removeImageRecord(home: string, projectRoot: string): boolean {
  const file = imageRecordPath(home, projectRoot);
  if (!fs.existsSync(file) && !isLink(file)) return false;
  fs.rmSync(file, { force: true });
  return true;
}

function isLink(file: string): boolean {
  try {
    return fs.lstatSync(file).isSymbolicLink();
  } catch {
    return false;
  }
}

/**
 * `355`: after a prune, the record goes when the image it names was among `removedRefs` (the images the prune
 * really removed). The plugin removes images only through prune (also run after each build), so this is every
 * removal it makes. True when the record was removed.
 */
export function pruneImageRecord(home: string, projectRoot: string, removedRefs: readonly string[]): boolean {
  const record = readImageRecord(home, projectRoot);
  if (!record || !removedRefs.includes(record.tag)) return false;
  return removeImageRecord(home, projectRoot);
}

/** `355`: the image check's answer: the lines `ready` prints before the launch lines (none when current). */
export interface ImageCheckResult {
  state: "current" | "stale" | "unknown";
  tag: string | null;
  lines: string[];
}

/** `355`: the one line `ready` prints when the check cannot tell. Never says the image is current. */
export function unknownImageCheck(why: string): ImageCheckResult {
  return {
    state: "unknown",
    tag: null,
    lines: [
      `worker image: state unknown (${why}); a launch that finds no image refuses and leaves a launch-failed entry in the inbox`,
    ],
  };
}

/**
 * `355`: compare the tag a launch would need (computed exactly as `run` computes it) with the record. No
 * record: unknown, never current. A record naming another tag: stale, with the build step exactly as
 * `maestro-task-status.cjs excluded worker-image` prints it (`buildCommand`) and the inputs that changed,
 * named by `diffTagInputs` like the launcher's missing-image refusal.
 */
export function checkImageRecord(
  current: { tag: string; inputs: Record<string, unknown> },
  record: ImageRecord | null,
  buildCommand: string
): ImageCheckResult {
  if (!record) return unknownImageCheck("no image build is recorded for this project yet; the next build records one");
  if (record.tag === current.tag) return { state: "current", tag: current.tag, lines: [] };
  const diffs = diffTagInputs(record.inputs, current.inputs);
  return {
    state: "stale",
    tag: current.tag,
    lines: [
      `worker image: the launch needs ${current.tag}, but the last image built is ${record.tag}. Build it before launching:`,
      `  ${buildCommand}`,
      ...(diffs.length ? [`  inputs that changed since then: ${diffs.join("; ")}`] : []),
    ],
  };
}

export function imageTag(spec: ImageSpec): string {
  const hash = crypto
    .createHash("sha256")
    .update(JSON.stringify(imageTagInputs(spec)))
    .digest("hex")
    .slice(0, 12);
  const slug =
    path
      .basename(spec.projectRoot)
      .toLowerCase()
      .replace(/[^a-z0-9_.-]/g, "-")
      .replace(/^[-.]+/, "") || "project";
  return `maestro-worker-${slug}:${hash}`;
}

/**
 * The paths the image trusts: the project's real path and its parent directory. A task's worktree
 * is the sibling `<repo>-task-N`, which the image (one per project, not per task) cannot name, and
 * Claude Code treats a trusted ancestor as trusting what is under it. The parent holds only what
 * the launcher mounts, so trusting it inside the container widens nothing.
 */
export function trustedPaths(projectRoot: string): string[] {
  const parent = path.dirname(projectRoot);
  return parent === projectRoot || parent === path.dirname(parent) ? [projectRoot] : [projectRoot, parent];
}

/**
 * The pre-filled `~/.claude.json`: onboarding done, theme set, the project and its worktrees trusted.
 * `187`: the two Code Mode confirmations are accepted too, so a worker started with `CODE_MODE_ENV=1`
 * meets no "turn on Code Mode" dialog; they are read only when Code Mode is on.
 */
export function claudeJsonFor(projectRoot: string): string {
  const projects: Record<string, unknown> = {};
  for (const p of trustedPaths(projectRoot)) projects[p] = { hasTrustDialogAccepted: true };
  return `${JSON.stringify(
    {
      hasCompletedOnboarding: true,
      theme: "dark",
      codeModeCaveatsAcceptedV1: true,
      codeModeAutoModeCaveatAcceptedV1: true,
      projects,
    },
    null,
    2
  )}\n`;
}

/**
 * `known_marketplaces.json` for the container: each marketplace's host entry with its install
 * location moved to the container path. Throws on a source carrying credentials in a URL.
 */
export function knownMarketplacesJsonFor(marketplaces: MarketplacePin[]): string {
  const out: Record<string, unknown> = {};
  for (const m of marketplaces) {
    if (/:\/\/[^/@\s]+@/.test(JSON.stringify(m.entry.source ?? null)))
      throw new Error(`marketplace "${m.name}" has credentials in its source URL; refusing to bake it into an image`);
    const location = `${CONTAINER_HOME}/.claude/plugins/marketplaces/${m.name}`;
    const source = m.entry.source;
    // `176`: a local-directory marketplace names a HOST path, which does not exist in the container
    // (only this repo is mounted there). Point it at the copy baked into the image.
    const local =
      source &&
      typeof source === "object" &&
      (source as { source?: unknown }).source === "directory" &&
      (m.dir || m.fromCache);
    out[m.name] = {
      ...m.entry,
      ...(local ? { source: { ...(source as Record<string, unknown>), path: location } } : {}),
      installLocation: location,
    };
  }
  return `${JSON.stringify(out, null, 2)}\n`;
}

/**
 * `339`: the `.claude-plugin/marketplace.json` of a marketplace the sandbox-exempt build makes from the installed
 * plugin copies (`MarketplacePin.fromCache`): one entry per pinned plugin of marketplace `name`, at
 * `./plugins/<plugin>` with its pinned version. Nothing is read from the marketplace's own source folder.
 */
export function cacheMarketplaceJson(name: string, plugins: readonly PluginPin[]): string {
  const entries = plugins
    .filter((p) => pluginParts(p.id).marketplace === name)
    .map((p) => ({ name: pluginParts(p.id).name, source: `./plugins/${pluginParts(p.id).name}`, version: p.version }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return `${JSON.stringify({ name, owner: { name }, plugins: entries }, null, 2)}\n`;
}

/** `176`: the image's own `~/.claude/settings.json`: it enables the plugins the host enabled at user scope. */
export function userSettingsJsonFor(pluginIds: string[]): string {
  const enabledPlugins: Record<string, boolean> = {};
  for (const id of [...new Set(pluginIds)].sort()) enabledPlugins[id] = true;
  return `${JSON.stringify({ enabledPlugins }, null, 2)}\n`;
}

/**
 * `233`: the secret files a worker is kept off by accident, as permission-rule path patterns. A deny
 * rule beats any allow rule and the rule syntax has no negation, so `.env*` cannot be denied whole
 * while `.env*.example` stays readable: the common environment names are listed here and the
 * PreToolUse guard (`maestro-secret-guard.js`) judges every other `.env.<name>` by the same
 * allow/deny matrix (the `.example`, `.sample`, `.template` and `.dist` suffixes stay allowed).
 */
export const SECRET_FILE_PATTERNS: readonly string[] = [
  "**/.env",
  ...["local", "development", "dev", "production", "prod", "staging", "stage", "test", "ci", "*.local"].map(
    (n) => `**/.env.${n}`
  ),
  "**/.credentials.json",
  "**/*.pem",
  "**/id_rsa*",
  "**/.npmrc",
];

/**
 * `285`: the credentials folder's container path as permission-rule patterns (`//` marks an absolute
 * path). Always baked in, whether or not a project sets `worker_credentials`, so the setting never changes
 * the image tag; adding them changed it once.
 */
export const CREDENTIALS_DIR_PATTERNS: readonly string[] = [
  `/${CONTAINER_CREDENTIALS_DIR}`,
  `/${CONTAINER_CREDENTIALS_DIR}/**`,
];

/** `233`: the Read and Edit deny rules for {@link SECRET_FILE_PATTERNS}, and `285`'s {@link CREDENTIALS_DIR_PATTERNS}. */
export function secretFileDenyRules(): string[] {
  return ["Read", "Edit"].flatMap((tool) =>
    [...SECRET_FILE_PATTERNS, ...CREDENTIALS_DIR_PATTERNS].map((p) => `${tool}(${p})`)
  );
}

/**
 * Managed settings baked in: the container is the isolation, so Claude Code's own sandbox is off, and
 * the host's secret-file protection (a user-level hook and the sandbox read deny, neither of which
 * reaches the image) is replaced by deny rules (`233`). `272`: the claude-tools guardrails rule is
 * written for a sandboxed host session, so in a container it only costs context and hand-offs;
 * `claudeMdExcludes` keeps it out (managed settings, since a `--settings` override may not honor the key).
 */
export const GUARDRAILS_RULE_EXCLUDE = "**/.claude/rules/guardrails.md";

export function managedSettingsJson(): string {
  const settings = {
    sandbox: { enabled: false },
    claudeMdExcludes: [GUARDRAILS_RULE_EXCLUDE],
    permissions: { deny: secretFileDenyRules() },
  };
  return `${JSON.stringify(settings, null, 2)}\n`;
}

function pluginParts(id: string): { name: string; marketplace: string } {
  const at = id.indexOf("@");
  return at < 0 ? { name: id, marketplace: "local" } : { name: id.slice(0, at), marketplace: id.slice(at + 1) };
}

/** Where a pinned plugin lives inside the container. */
export function containerPluginPath(p: PluginPin): string {
  const { name, marketplace } = pluginParts(p.id);
  return `${CONTAINER_HOME}/.claude/plugins/cache/${marketplace}/${name}/${p.version}`;
}

/** `installed_plugins.json` for the container: the pinned plugins at their container paths. */
export function installedPluginsJsonFor(pins: PluginPin[]): string {
  const plugins: Record<string, unknown[]> = {};
  for (const p of pins) plugins[p.id] = [{ scope: "user", installPath: containerPluginPath(p), version: p.version }];
  return `${JSON.stringify({ version: 2, plugins }, null, 2)}\n`;
}

export interface GatherInput {
  home: string;
  uid: number;
  gid: number;
  claudeVersion: string;
  /** `name@version` strings from the caller, merged over the known hook dependencies. */
  extraPackages?: string[];
  /** `verify_command` from maestro.json; its command words can name extra apt packages. */
  verifyCommand?: string | null;
  /** `262`: `worker_image` from maestro.json, as read (unvalidated). An invalid value makes `gatherImageSpec` throw. */
  workerImage?: unknown;
  /** `279`: `worker_skip_plugins` from maestro.json, as read (unvalidated). An invalid value makes `gatherImageSpec` throw. */
  workerSkipPlugins?: unknown;
  /**
   * `339`: the fragment `worker_image.dockerfile` names, already read and checked (`committedImageInputs`), used
   * instead of reading the file again. Its path must be the one `workerImage` names, or `gatherImageSpec` throws.
   */
  fragment?: DockerfileFragment | null;
}

/**
 * The image spec for a project: the plugins its `.claude/settings.json` / `settings.local.json`
 * enable, pinned to the versions the host has installed, plus the hook dependencies they need.
 * `279`: `@builtin` plugins and the ids `worker_skip_plugins` lists are left out before pinning.
 * `missing` names enabled plugins with no host install, which the caller must refuse on.
 */
export function gatherImageSpec(projectRoot: string, g: GatherInput): { spec: ImageSpec; missing: string[] } {
  const image = parseWorkerImage(g.workerImage);
  if (!image.ok) throw new Error(image.message);
  // `286`: read and checked here, so a missing file or a refused line stops the build or launch first.
  const fragment = image.setting.dockerfile ? fragmentFor(projectRoot, image.setting.dockerfile, g.fragment) : null;
  const skip = parseWorkerSkipPlugins(g.workerSkipPlugins);
  if (!skip.ok) throw new Error(skip.message);
  // `279`: a `@builtin` plugin and a skipped one are dropped here, before pinning, so they are never copied,
  // enabled in the image's user settings, reported missing or part of the tag. A skipped id no settings file
  // enables changes nothing.
  const carried = (ids: string[]) => ids.filter((id) => imageCarries(id, skip.plugins));
  // `176`: the user's own enabled plugins count too. The worker session loads them exactly like the
  // host session does (on this machine `maestro@maestro` supplies the workflow's agents and skills).
  const userPlugins = [
    ...new Set(carried(enabledPluginIds(readJsonSafe(path.join(g.home, ".claude", "settings.json"))))),
  ].sort();
  const ids = [
    ...carried(enabledPluginIds(readJsonSafe(path.join(projectRoot, ".claude", "settings.json")))),
    ...carried(enabledPluginIds(readJsonSafe(path.join(projectRoot, ".claude", "settings.local.json")))),
    ...userPlugins,
  ];
  const installed = readJsonSafe(path.join(g.home, ".claude", "plugins", "installed_plugins.json"));
  const pinned = pinPlugins(ids, installed);
  // An install whose files are gone cannot be copied into the image: refuse it like an absent one.
  const pins = pinned.pins.filter((p) => fs.existsSync(p.installPath));
  const missing = [...pinned.missing, ...pinned.pins.filter((p) => !pins.includes(p)).map((p) => p.id)].sort();
  const known = readJsonSafe(path.join(g.home, ".claude", "plugins", "known_marketplaces.json"));
  const marketplaces: MarketplacePin[] = [];
  for (const name of [...new Set(pins.map((p) => pluginParts(p.id).marketplace))].sort()) {
    const entry = known && typeof known === "object" ? (known as Record<string, unknown>)[name] : undefined;
    if (!entry || typeof entry !== "object") continue;
    const loc = (entry as { installLocation?: unknown }).installLocation;
    marketplaces.push({
      name,
      entry: entry as Record<string, unknown>,
      dir: typeof loc === "string" && fs.existsSync(loc) && fs.statSync(loc).isDirectory() ? loc : null,
    });
  }
  return {
    spec: {
      projectRoot,
      uid: g.uid,
      gid: g.gid,
      claudeVersion: g.claudeVersion,
      plugins: pins,
      marketplaces,
      userPlugins: userPlugins.filter((id) => pins.some((p) => p.id === id)),
      toolchain: withWorkerImage(detectToolchain(projectRoot, g.verifyCommand), image.setting),
      npmPackages: hookPackagesFor(
        [
          ...pins.flatMap((p) => [path.join(p.installPath, "hooks"), path.join(p.installPath, "scripts")]),
          path.join(projectRoot, ".claude", "hooks"),
          path.join(projectRoot, ".claude", "scripts"),
        ],
        parsePackageSpecs(g.extraPackages ?? [])
      ),
      ...(fragment ? { dockerfileFragment: fragment } : {}),
    },
    missing,
  };
}

/** `286`: the Dockerfile lines for a fragment: a comment naming it, then its checked instructions. None without one. */
function fragmentLines(fragment: DockerfileFragment | undefined): string[] {
  if (!fragment) return [];
  const where = parseWorkerImage({ dockerfile: fragment.path });
  if (!where.ok) throw new Error(where.message);
  const checked = checkDockerfileFragment(fragment.text, fragment.path);
  if (!checked.ok) throw new Error(checked.message);
  return [`# worker_image.dockerfile: ${fragment.path}`, ...checked.instructions];
}

export function dockerfileFor(spec: ImageSpec): string {
  const pkgs = Object.entries(spec.npmPackages)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([n, v]) => ` ${n}@${v}`)
    .join("");
  const own = `${spec.uid}:${spec.gid}`;
  const tc = toolchainOf(spec);
  // `262`: the project's own list and Rust version are re-checked here, so hand-built input never reaches the file.
  const image = parseWorkerImage({
    ...(tc.extraApt ? { apt: tc.extraApt } : {}),
    ...(tc.rust ? { rust: tc.rust } : {}),
    ...(tc.node ? { node: tc.node } : {}),
  });
  if (!image.ok) throw new Error(image.message);
  const rustApt = image.setting.rust ? ["curl", "gcc", "libc6-dev"] : [];
  // `283`: jq is what an inline status line command usually parses its input with.
  const apt = [
    ...new Set(["git", "ca-certificates", "bash", "python3", "jq", ...tc.apt, ...rustApt, ...image.setting.apt]),
  ].join(" ");
  // `262`: rustup at that exact version (cargo comes with it), system-wide so the worker user finds it.
  const rust = image.setting.rust
    ? [
        "ENV RUSTUP_HOME=/usr/local/rustup CARGO_HOME=/usr/local/cargo PATH=/usr/local/cargo/bin:${PATH}",
        "RUN curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y --no-modify-path --profile minimal " +
          `--default-toolchain ${image.setting.rust} \\`,
        " && chmod -R a+rwX /usr/local/rustup /usr/local/cargo",
      ]
    : [];
  // `273`: each extra node major is copied whole from the official image of that major (node, npm, npx) to a
  // fixed folder; the base image's node stays the one on PATH.
  const extraNode = image.setting.node.map(
    (v) => `COPY --from=node:${v}-${EXTRA_NODE_VARIANT} /usr/local/ ${EXTRA_NODE_DIR}/${v}/`
  );
  // The browser the project's vitest config names, at the playwright version the project pins.
  const browsers =
    tc.playwright && tc.browsers.length
      ? [
          "ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright",
          `RUN npm exec --yes playwright@${tc.playwright} -- install --with-deps ${tc.browsers.join(" ")} \\`,
          " && chmod -R a+rX /ms-playwright && rm -rf /var/lib/apt/lists/* && npm cache clean --force",
        ]
      : [];
  // `286`: the project's fragment, re-checked here like the setting above, as the checked instructions. It
  // goes after the last root toolchain layer and before the user creation, so everything maestro lays down
  // after it (the user, the managed settings, the herdr and plugin copies, the final USER) still follows.
  const fragment = fragmentLines(spec.dockerfileFragment);
  return [
    `FROM ${spec.baseImage ?? BASE_IMAGE}`,
    "RUN apt-get update \\",
    ` && apt-get install -y --no-install-recommends ${apt} \\`,
    " && rm -rf /var/lib/apt/lists/* \\",
    ` && npm install -g @anthropic-ai/claude-code@${spec.claudeVersion}${pkgs} \\`,
    " && npm cache clean --force",
    "ENV NODE_PATH=/usr/local/lib/node_modules",
    ...packageManagerInstall(tc.packageManager),
    ...(tc.just ? [`RUN npm install -g ${JUST_NPM_PACKAGE} && npm cache clean --force`] : []),
    ...rust,
    ...extraNode,
    ...browsers,
    ...fragment,
    "# The container user takes the host user's uid/gid so files written in the repo stay theirs.",
    `RUN (userdel -r node || true) \\`,
    ` && (getent group ${spec.gid} >/dev/null || groupadd -g ${spec.gid} ${CONTAINER_USER}) \\`,
    ` && useradd -m -u ${spec.uid} -g ${spec.gid} -d ${CONTAINER_HOME} -s /bin/bash ${CONTAINER_USER}`,
    // `216`: the pnpm store volume copies this folder's owner on first use, so the worker can write it.
    `RUN mkdir -p ${CONTAINER_PNPM_STORE} && chown ${own} ${CONTAINER_PNPM_STORE}`,
    "COPY managed-settings.json /etc/claude-code/managed-settings.json",
    // `217`: the hook command that writes the worker's herdr state.
    `COPY herdr-state.cjs ${CONTAINER_HERDR_HOOK}`,
    `USER ${spec.uid}:${spec.gid}`,
    `ENV HOME=${CONTAINER_HOME}`,
    `WORKDIR ${CONTAINER_HOME}`,
    `COPY --chown=${own} claude.json ${CONTAINER_HOME}/.claude.json`,
    `COPY --chown=${own} installed_plugins.json ${CONTAINER_HOME}/.claude/plugins/installed_plugins.json`,
    `COPY --chown=${own} plugins/ ${CONTAINER_HOME}/.claude/plugins/cache/`,
    `COPY --chown=${own} known_marketplaces.json ${CONTAINER_HOME}/.claude/plugins/known_marketplaces.json`,
    `COPY --chown=${own} marketplaces/ ${CONTAINER_HOME}/.claude/plugins/marketplaces/`,
    `COPY --chown=${own} user-settings.json ${CONTAINER_HOME}/.claude/settings.json`,
    "",
  ].join("\n");
}

/**
 * `176`: a shell script that prints, one per line, each plugin the image should carry but does not:
 * a pinned plugin whose install directory is not in the image, or a user-scope one its baked user
 * settings do not enable. The launcher runs it in the image (`sh -c`) before starting a worker.
 */
export function imagePluginProbe(spec: ImageSpec): string {
  const lines = spec.plugins.map(
    (p) => `[ -d ${shellQuoteAlways(containerPluginPath(p))} ] || echo ${shellQuoteAlways(p.id)}`
  );
  for (const id of spec.userPlugins ?? [])
    lines.push(
      `grep -q ${shellQuoteAlways(`"${id}": true`)} ${CONTAINER_HOME}/.claude/settings.json || echo ${shellQuoteAlways(id)}`
    );
  return `${lines.join("; ")}${lines.length ? "" : ":"}`;
}

/** The plugin ids a probe run printed (blank lines dropped, repeats merged, sorted). */
export function parseProbeOutput(out: string): string[] {
  return [
    ...new Set(
      out
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean)
    ),
  ].sort();
}

/** The launcher's refusal for an image without plugins the host session has enabled. */
export function missingPluginMessage(
  tag: string,
  missing: string[],
  buildCommand = "node .claude/scripts/maestro-worker-runtime.cjs image"
): string {
  return (
    `the worker image ${tag} does not carry ${missing.length === 1 ? "this plugin" : "these plugins"} ` +
    `the host session has enabled: ${missing.join(", ")}. A worker started on it would stop mid-run on a ` +
    `missing agent or skill. Rebuild the image: ${buildCommand} ` +
    `(if that reuses this image, remove it first with docker image rm ${tag}).`
  );
}

/**
 * Names that never enter an image: `.git` and `node_modules` (bulk), and anything that looks like
 * a credential. Matched against every path segment, so a nested `.env` is caught too.
 */
export function isExcludedName(name: string): boolean {
  return (
    name === ".git" ||
    name === "node_modules" ||
    name === ".npmrc" ||
    name === ".credentials.json" ||
    name.startsWith(".env") ||
    name.startsWith("id_rsa") ||
    name.endsWith(".pem")
  );
}

/** True when any segment of a `/`-or-`\`-separated relative path is an excluded name. */
export function isExcludedPath(rel: string): boolean {
  return rel.split(/[\\/]/).some((seg) => seg !== "" && isExcludedName(seg));
}

/** The `.dockerignore` written into the context: the same exclusions, as a second line of defence. */
export function dockerignoreText(): string {
  return `${["**/.git", "**/node_modules", "**/.env*", "**/.credentials.json", "**/*.pem", "**/id_rsa*", "**/.npmrc"].join("\n")}\n`;
}

/**
 * `180`: a path left out of the plugin marketplace copy baked into the image, on top of
 * `isExcludedPath`: the repository's epic data (`.claude/epics/`, every `inbox/` included, and `235`'s
 * task scopes in `.claude/managed-tasks/`). It holds
 * reports and decisions, not plugin files, and a worker reads the live epic through the bind-mounted repo.
 */
export function isMarketplaceExcluded(rel: string): boolean {
  if (isExcludedPath(rel)) return true;
  const segs = rel.split(/[\\/]/).filter(Boolean);
  for (let i = 0; i + 1 < segs.length; i += 1)
    if (segs[i] === ".claude" && (segs[i + 1] === "epics" || segs[i + 1] === "managed-tasks")) return true;
  return false;
}

export interface ContextIO {
  /**
   * Copy `from` into `to`, never an excluded path; when `tracked` is given, copy only those files
   * (relative to `from`). `excluded` replaces `isExcludedPath` as the test for what to leave out.
   */
  copyDir: (from: string, to: string, tracked?: string[] | null, excluded?: (rel: string) => boolean) => void;
  /** The git-tracked files of `dir` when it is a git repo, else null. Needs a spawn, so the CLI supplies it. */
  trackedFiles?: (dir: string) => string[] | null;
}

/**
 * Write the build context into `dir`: the Dockerfile, the pre-filled `.claude.json`, managed
 * settings, `installed_plugins.json` and a copy of each pinned plugin's installed files. Nothing in
 * it comes from a credential file.
 */
export function writeBuildContext(dir: string, spec: ImageSpec, overrides: Partial<ContextIO> = {}): void {
  const io: ContextIO = { ...defaultContextIO, ...overrides };
  fs.mkdirSync(dir, { recursive: true });
  const put = (name: string, text: string) => fs.writeFileSync(path.join(dir, name), text);
  put("Dockerfile", dockerfileFor(spec));
  put("claude.json", claudeJsonFor(spec.projectRoot));
  put("managed-settings.json", managedSettingsJson());
  put("herdr-state.cjs", herdrStateScript());
  put("installed_plugins.json", installedPluginsJsonFor(spec.plugins));
  put("user-settings.json", userSettingsJsonFor(spec.userPlugins ?? []));
  const marketplaces = spec.marketplaces ?? [];
  put("known_marketplaces.json", knownMarketplacesJsonFor(marketplaces));
  fs.mkdirSync(path.join(dir, "plugins"), { recursive: true });
  fs.mkdirSync(path.join(dir, "marketplaces"), { recursive: true });
  put(".dockerignore", dockerignoreText());
  const copy = (from: string, to: string, excluded?: (rel: string) => boolean) =>
    io.copyDir(from, to, io.trackedFiles?.(from) ?? null, excluded);
  for (const m of marketplaces) if (m.dir) copy(m.dir, path.join(dir, "marketplaces", m.name), isMarketplaceExcluded);
  // `339`: a marketplace made from the installed plugin copies: its manifest, and each of its plugins at the path
  // the manifest names, copied from the plugin's own install folder (the one the image's plugins come from too).
  for (const m of marketplaces) {
    if (!m.fromCache) continue;
    const root = path.join(dir, "marketplaces", m.name);
    fs.mkdirSync(path.join(root, ".claude-plugin"), { recursive: true });
    fs.writeFileSync(path.join(root, ".claude-plugin", "marketplace.json"), cacheMarketplaceJson(m.name, spec.plugins));
    for (const p of spec.plugins) {
      const { name, marketplace } = pluginParts(p.id);
      if (marketplace === m.name) copy(p.installPath, path.join(root, "plugins", name));
    }
  }
  for (const p of spec.plugins) {
    const { name, marketplace } = pluginParts(p.id);
    copy(p.installPath, path.join(dir, "plugins", marketplace, name, p.version));
  }
}

const defaultContextIO: ContextIO = {
  copyDir: (from, to, tracked, excluded = isExcludedPath) => {
    if (tracked) {
      fs.mkdirSync(to, { recursive: true });
      for (const rel of tracked) {
        const src = path.join(from, rel);
        if (excluded(rel) || !fs.existsSync(src)) continue;
        fs.mkdirSync(path.dirname(path.join(to, rel)), { recursive: true });
        fs.cpSync(src, path.join(to, rel));
      }
      return;
    }
    fs.cpSync(from, to, {
      recursive: true,
      filter: (src) => !excluded(path.relative(from, src)),
    });
  },
};

// ------------------------------------------------------------------------------------ prune (`180`)

/** Repository prefix every worker image carries (`imageTag`). */
export const WORKER_IMAGE_PREFIX = "maestro-worker-";
/** Image label naming the project a worker image was built for (set by the launcher's build). */
export const PROJECT_LABEL = "maestro.worker.project";

/** A short stable id for a project root, used as the image label's value. */
export function projectLabelFor(projectRoot: string): string {
  return crypto.createHash("sha256").update(projectRoot).digest("hex").slice(0, 12);
}

export interface PruneImage {
  /** `repository:tag`. */
  ref: string;
  /** Full image id (`sha256:...`), when known. */
  id: string;
  bytes: number;
  /** The PROJECT_LABEL value, or null for an image built before labels. */
  label: string | null;
}

export interface PruneContainer {
  name: string;
  /** The image the container was created from: a ref or an id (docker reports either). */
  image: string;
  running: boolean;
}

export interface PruneInput {
  /** The current tag from `imageTag`, or null when it could not be computed (then no image is removed). */
  currentTag: string | null;
  projectLabel: string;
  images: PruneImage[];
  containers: PruneContainer[];
}

export interface PrunePlan {
  removeContainers: PruneContainer[];
  removeImages: PruneImage[];
  /** Bytes freed by removing `removeImages` (an image id shared by two refs counts once). */
  bytes: number;
  /** Why an image of this project's worker repository was left: in use, the current tag, or tag unknown. */
  kept: Array<{ ref: string; reason: string }>;
  /** Unlabelled images of this repository: not provably this project's, never removed; the user may run `command`. */
  skipped: Array<{ ref: string; bytes: number; command: string }>;
  /** Removals docker refused, filled in by the launcher after it ran them; never counted as freed. */
  failed?: Array<{ kind: "image" | "container"; name: string; reason: string }>;
  /** Docker queries that failed (ps, inspect), each a full sentence: a failed query is never an empty result. */
  queryFailures?: string[];
}

function repositoryOf(ref: string): string {
  const slash = ref.lastIndexOf("/");
  const colon = ref.lastIndexOf(":");
  return colon > slash ? ref.slice(0, colon) : ref;
}

function sameImage(ref: string, img: PruneImage): boolean {
  if (ref === img.ref) return true;
  const bare = (s: string) => s.replace(/^sha256:/, "");
  const a = bare(ref);
  const b = bare(img.id);
  return a.length >= 6 && /^[0-9a-f]+$/.test(a) && b.startsWith(a);
}

/**
 * Which worker images and containers prune removes. With no current tag nothing is "this project's",
 * so nothing is removed. Only an image of THIS project's worker
 * repository (`maestro-worker-<slug>`, the current tag's repository) that carries this project's
 * label is a candidate; an unlabelled one is reported as skipped, never removed; other projects' worker images and any other image are never touched. An
 * image used by a running container (any container) and the current tag are kept. A worker
 * container is one named `maestro-worker-*`; only a stopped one whose image is this project's goes.
 */
export function planPrune(input: PruneInput): PrunePlan {
  const kept: PrunePlan["kept"] = [];
  const skipped: PrunePlan["skipped"] = [];
  const repo = input.currentTag ? repositoryOf(input.currentTag) : null;
  const sameRepo = (i: PruneImage) => repo !== null && repositoryOf(i.ref) === repo;
  // `180` (m005): only an image PROVEN to be this project's (its label matches) is ever removed. An
  // unlabelled image of the same repository predates the label: it is listed as skipped instead.
  const projectImages = input.images.filter((i) => sameRepo(i) && i.label === input.projectLabel);
  const current = input.currentTag ? input.images.find((i) => i.ref === input.currentTag) : undefined;
  const running = input.containers.filter((c) => c.running);
  for (const img of input.images) {
    if (!sameRepo(img) || img.label !== null) continue;
    if (img.ref === input.currentTag || (current && img.id && img.id === current.id)) continue;
    if (running.some((c) => sameImage(c.image, img))) continue;
    skipped.push({ ref: img.ref, bytes: img.bytes, command: `docker rmi ${img.ref}` });
  }

  const removeContainers = input.containers.filter(
    (c) => !c.running && c.name.startsWith(WORKER_IMAGE_PREFIX) && projectImages.some((i) => sameImage(c.image, i))
  );
  const removeImages: PruneImage[] = [];
  const doomedIds = new Set<string>();
  for (const img of projectImages) {
    if (img.ref === input.currentTag || (current && img.id && img.id === current.id)) {
      kept.push({ ref: img.ref, reason: "current tag" });
    } else if (running.some((c) => sameImage(c.image, img))) {
      kept.push({ ref: img.ref, reason: "in use by a running container" });
    } else {
      removeImages.push(img);
      doomedIds.add(img.id || img.ref);
    }
  }
  const sizeById = new Map<string, number>();
  for (const img of removeImages) sizeById.set(img.id || img.ref, img.bytes);
  let bytes = 0;
  for (const id of doomedIds) bytes += sizeById.get(id) ?? 0;
  return { removeContainers, removeImages, bytes, kept, skipped };
}

/** `1.5 GB` style size. */
export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let v = n / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i += 1;
  }
  return `${v.toFixed(1)} ${units[i]}`;
}

/** The report prune prints. `dryRun` words it as "would remove" and removes nothing. */
export function formatPrune(plan: PrunePlan, dryRun: boolean, note?: string): string {
  const lines: string[] = [];
  if (note) lines.push(note);
  const removed = plan.removeContainers.length + plan.removeImages.length;
  if (!removed) {
    // Only when nothing was attempted: a refused removal is reported below, never as "nothing needed".
    // "Needed" claims prune looked and found nothing; with a skipped image or a note it did not mean that.
    if (!plan.failed?.length && !plan.queryFailures?.length)
      lines.push(
        plan.skipped.length || note
          ? "maestro worker prune: nothing was removed"
          : "maestro worker prune: nothing needed removing"
      );
  } else {
    const verb = dryRun ? "would remove" : "removed";
    for (const c of plan.removeContainers) lines.push(`${verb} stopped container ${c.name}`);
    for (const i of plan.removeImages) lines.push(`${verb} image ${i.ref} (${formatBytes(i.bytes)})`);
    lines.push(
      `${dryRun ? "would free" : "freed"} ${formatBytes(plan.bytes)}${dryRun ? " (dry run: nothing was removed)" : ""}`
    );
  }
  for (const f of plan.failed ?? [])
    lines.push(
      `could not remove ${f.kind === "image" ? "image" : "stopped container"} ${f.name}${f.reason ? `: ${f.reason}` : ""}`
    );
  for (const q of plan.queryFailures ?? []) lines.push(q);
  for (const k of plan.kept) lines.push(`kept ${k.ref} (${k.reason})`);
  for (const s of plan.skipped)
    lines.push(
      `skipped ${s.ref} (${formatBytes(s.bytes)}): not labelled for this project, so not proven to be its image; to remove it yourself run: ${s.command}`
    );
  return `${lines.join("\n")}\n`;
}
