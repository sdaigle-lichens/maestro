// `289`: a command excluded from Claude Code's Bash sandbox runs outside it, so it must never run a file
// or a project command a sandboxed session could write.
//
// - `protectedPluginCopy` names the ONE place an excluded command may run a file from: the installed
//   maestro plugin (installed_plugins.json: the install scoped to this project, else its main checkout's
//   project-scope one, else the user-scope one; never another project's, `356`), and only when no
//   folder a sandboxed session can write (or rename into) holds it. Never `__dirname`, never the project's
//   `.claude/scripts` copy. It generalises task 218's advance-branch helper check.
// - `excludedCommands` is every sandbox exclusion maestro writes: absolute paths into that copy, each pinned
//   to the main checkout with `--project <main>` (or the installer's and the renderer's project argument).
//   With no protected copy there are none, and `needBang` names the commands the user then runs with `!`.
// - `excludedCommandText` is the exact text of one of them, for skills and messages (`--print <id>`).
// - `hardenExcludedRun` is what an excluded script does first when it runs pinned: it drops GIT_* from its
//   environment, turns project hooks, fsmonitor, filters, merge and diff drivers and other git programs off
//   for every git it starts, and picks the checkout it acts on from the pinned main checkout, never from the
//   cwd alone. `applyExcludedRun` (and the installer's `pinInstallerGit`) then wraps the caller's
//   `child_process` so every git gets GIT_DIR and GIT_WORK_TREE of the verified checkout it acts from
//   (`verifiedCheckouts`: main's real `.git` folder, or a worktree admin folder found by its back-pointer):
//   git never searches for a `.git`, so one planted in a subfolder is never read.
//
// `fs`/`path`/`os` only: git is run through the caller's runner and `child_process` module. Rides the `maestro-skill-availability` bundle.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { compareRuntimeVersions } from "./runtime-version.js";
import { isSandboxed } from "./skill-availability.js";
import { maestroInstallEntries } from "./installed-plugins.js";
import { BUSYBOX, SHELL_NAMES, isShellProgram } from "./shell-names.js";
import { isContainerWorker } from "./docker-worker.js";
import { SH_SETTERS, WRAPPER_NAMES, isWrapper, wrappedRuns, type WrapJudges } from "./git-spawn-wrappers.js";
import { userConfigDirs, userSettingsFiles } from "./user-settings-files.js";

type Env = NodeJS.ProcessEnv;
type Json = Record<string, unknown> | null;

/**
 * The sandbox exclusions maestro writes, by id. `merge`, `rebase` and `switch-back` (the host merge, the
 * rebase that starts it and the main checkout's return to the default branch, `HOST_ONLY_IDS`) are printable,
 * never excluded: the user runs them with `!`, so they name the protected copy like an exclusion does.
 */
export const EXCLUDED_IDS = [
  "render",
  "worktree",
  "worker-worktree",
  "freeform-check",
  "docker-merge",
  "agent-forks-update",
  "report-reconcile",
  "approve",
  "approval-escalate",
  "approval-check",
  "finish-worker",
  "worker-image",
  "worker-prune",
  "install",
] as const;
export type ExcludedId = (typeof EXCLUDED_IDS)[number];
export const HOST_ONLY_IDS = ["merge", "rebase", "switch-back"] as const;
/**
 * `319`: commands a plugin skill hands the user as a `!` line and that are no sandbox exclusion or host
 * merge step. Printed like `HOST_ONLY_IDS` (always `! `, from the protected copy), never excluded.
 */
export const USER_RUN_IDS = ["uninstall"] as const;
export type PrintableId = ExcludedId | (typeof HOST_ONLY_IDS)[number] | (typeof USER_RUN_IDS)[number];

/** The scripts the entries run, and the arguments after the script. `{main}` is the pinned main checkout. */
const ENTRY_SHAPE: Record<PrintableId, { script: string; pinned: (main: string) => string; any: boolean }> = {
  render: { script: "maestro-render-orchestrator.cjs", pinned: (m) => m, any: false },
  worktree: { script: "maestro-task-status.cjs", pinned: (m) => `--project ${m} worktree`, any: true },
  "worker-worktree": { script: "maestro-task-status.cjs", pinned: (m) => `--project ${m} worker-worktree`, any: true },
  "freeform-check": { script: "maestro-task-status.cjs", pinned: (m) => `--project ${m} freeform-check`, any: true },
  "docker-merge": { script: "maestro-task-status.cjs", pinned: (m) => `--project ${m} docker-merge`, any: true },
  "agent-forks-update": { script: "maestro-agent-forks.cjs", pinned: (m) => `--project ${m} update`, any: true },
  // `344`: the report reconcile (`list`, `show`, `apply`) opens the machine-wide report store under ~/.claude, which
  // the sandbox hides; `apply` reads its merged texts only from inside the checkout (`readProjectTextFile`).
  "report-reconcile": { script: "maestro-report-reconcile.cjs", pinned: (m) => `--project ${m}`, any: true },
  approve: { script: "maestro-epic.cjs", pinned: (m) => `--project ${m} approve`, any: true },
  "approval-escalate": { script: "maestro-epic.cjs", pinned: (m) => `--project ${m} approval-escalate`, any: true },
  "approval-check": { script: "maestro-epic.cjs", pinned: (m) => `--project ${m} approval-check`, any: true },
  // `330`: removes a merged worker's task worktree and deletes its branch (`git branch -d`), git only.
  "finish-worker": { script: "maestro-epic.cjs", pinned: (m) => `--project ${m} finish-worker`, any: true },
  // `339`: builds the worker image from the inputs committed on the default branch (`committedImageInputs`), and
  // prunes this project's labelled worker images and stopped worker containers. Exact entries: no argument passes.
  "worker-image": { script: "maestro-worker-runtime.cjs", pinned: (m) => `--project ${m} image`, any: false },
  "worker-prune": { script: "maestro-worker-runtime.cjs", pinned: (m) => `--project ${m} prune`, any: false },
  install: { script: "maestro-install.js", pinned: (m) => m, any: true },
  merge: { script: "maestro-task-status.cjs", pinned: (m) => `--project ${m} merge`, any: false },
  rebase: { script: "maestro-task-status.cjs", pinned: (m) => `--project ${m} rebase`, any: false },
  "switch-back": { script: "maestro-task-status.cjs", pinned: (m) => `--project ${m} switch-back`, any: false },
  uninstall: { script: "maestro-uninstall.js", pinned: (m) => m, any: false },
};

/**
 * `319`: the oldest installed plugin that runs every command `ENTRY_SHAPE` pins to it (`--project` first
 * shipped in 0.16.92, task 289; `finish-worker` in 0.16.106, task 330; `worker-image` and `worker-prune` in 0.16.108, task 339; `report-reconcile` in 0.16.118, task 344; `--session` on `worktree` and `freeform-check` in 0.16.177, task 426). An installed copy recorded older than this is no protected copy: its scripts
 * would answer `unknown command` to the printed line. **Every new or changed pinned entry (a new id, a new
 * flag or subcommand in `pinned`, a new script) raises this floor to the plugin version that first ships it.**
 * `447` did not raise it: `finish-worker` now accepts a finished host worker, but the command's form is unchanged, and a
 * higher floor would turn every pinned command into a `! ` line until each project updates its plugin. An older
 * installed plugin refuses a host worker with its reason, as it did before.
 */
export const PINNED_COMMANDS_MIN_VERSION = "0.16.177";

/** Why an installed copy recorded at `version` is too old for the pinned commands, or null when it is not. */
export function tooOldForPinnedCommands(version: string | null): string | null {
  if (compareRuntimeVersions(version, PINNED_COMMANDS_MIN_VERSION) !== "older") return null;
  return `the installed maestro plugin ${version} is older than ${PINNED_COMMANDS_MIN_VERSION}, the first version that runs the commands maestro pins to it; update the plugin with /plugin, then run /reload-plugins`;
}

/**
 * The relative entries maestro wrote before `289`, by exact text. A relative path matches a file planted
 * under any cwd, so they are replaced by an update, dropped from a worktree's copied settings and removed by
 * an uninstall. Only these exact texts: an entry the user wrote is never changed.
 */
export const RETIRED_EXCLUDED: readonly string[] = [
  "node .claude/scripts/maestro-render-orchestrator.cjs",
  "node .claude/scripts/maestro-render-orchestrator.cjs .",
  "node .claude/scripts/maestro-task-status.cjs worktree *",
  "node .claude/scripts/maestro-task-status.cjs worker-worktree *",
  "node .claude/scripts/maestro-task-status.cjs freeform-check *",
  "node .claude/scripts/maestro-task-status.cjs merge *",
  "node .claude/scripts/maestro-agent-forks.cjs update *",
  "node .claude/scripts/maestro-epic.cjs approve *",
  "node .claude/scripts/maestro-epic.cjs approval-escalate *",
  "node .claude/scripts/maestro-epic.cjs approval-check *",
];

/**
 * An absolute entry maestro wrote (this version or an older plugin's): `node <abs>/scripts/<one of ours>` then
 * a pinned project or `--project`. Matched by shape so an entry a plugin update made stale is recognised.
 */
const OURS_ABSOLUTE =
  /^node \/\S*\/scripts\/maestro-(?:render-orchestrator\.cjs \S+|task-status\.cjs --project \S+ (?:worktree|worker-worktree|freeform-check|docker-merge) \*|agent-forks\.cjs --project \S+ update \*|report-reconcile\.cjs --project \S+ \*|epic\.cjs --project \S+ (?:approve|approval-escalate|approval-check|finish-worker) \*|worker-runtime\.cjs --project \S+ (?:image|prune)|install\.js \S+ \*)$/;

export function isRetiredExcluded(value: unknown): boolean {
  return typeof value === "string" && RETIRED_EXCLUDED.includes(value);
}

export function isOursAbsoluteExcluded(value: unknown): boolean {
  return typeof value === "string" && OURS_ABSOLUTE.test(value);
}

function shellQuote(s: string): string {
  return `'${s.replace(/'/g, `'\\''`)}'`;
}

/** A word as the shell and Claude Code's rule matcher read it: plain when it can be, else single-quoted. */
export function shellWord(s: string): string {
  return /^[A-Za-z0-9_./@+=:,-]+$/.test(s) ? s : shellQuote(s);
}

function realPathOr(p: string): string {
  try {
    return fs.realpathSync(p);
  } catch {
    return path.resolve(p);
  }
}

function readJsonOr(file: string): Json {
  try {
    const v: unknown = JSON.parse(fs.readFileSync(file, "utf8"));
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function expandHome(raw: string, home: string): string {
  let e = raw === "~" ? home : raw.startsWith("~/") ? path.join(home, raw.slice(2)) : raw;
  if (e.startsWith("//")) e = e.slice(1);
  return e;
}

function under(file: string, root: string): boolean {
  return file === root || file.startsWith(root.endsWith(path.sep) ? root : `${root}${path.sep}`);
}

/**
 * Folders a session started in `dir` can write, from everything that grants writes to a Linux or macOS Claude
 * Code sandbox: the working folder, the temp folders, and every settings file's `sandbox.filesystem.allowWrite`
 * and `permissions.additionalDirectories`. A glob entry counts from the folder before its first wildcard.
 */
export function workerWritableRoots(dir: string, settingsList: readonly unknown[], env: Env = process.env): string[] {
  const home = env.HOME || os.homedir();
  const roots = [dir, env.TMPDIR || os.tmpdir(), "/tmp/claude", "/private/tmp/claude"];
  for (const s of settingsList) {
    if (!s || typeof s !== "object") continue;
    const o = s as {
      sandbox?: { filesystem?: { allowWrite?: unknown } };
      permissions?: { additionalDirectories?: unknown };
    };
    for (const list of [o.sandbox?.filesystem?.allowWrite, o.permissions?.additionalDirectories]) {
      if (!Array.isArray(list)) continue;
      for (const raw of list) {
        if (typeof raw !== "string" || !raw) continue;
        let e = path.resolve(dir, expandHome(raw, home));
        const glob = e.search(/[*?[{]/);
        if (glob >= 0) e = path.dirname(`${e.slice(0, glob)}x`);
        roots.push(e);
      }
    }
  }
  return roots.map(realPathOr);
}

/** A managed-settings folder's settings: managed-settings.json and every managed-settings.d/*.json drop-in. */
function managedSettingsIn(dir: string): Json[] {
  let dropIns: string[] = [];
  try {
    dropIns = fs
      .readdirSync(path.join(dir, "managed-settings.d"))
      .filter((f) => f.endsWith(".json"))
      .sort()
      .map((f) => path.join(dir, "managed-settings.d", f));
  } catch {
    dropIns = [];
  }
  return [path.join(dir, "managed-settings.json"), ...dropIns].map(readJsonOr);
}

export const MANAGED_SETTINGS_DIRS = ["/etc/claude-code", "/Library/Application Support/ClaudeCode"];

export type UserSettingsState = { file: string; state: "read" | "absent" | "hidden"; json: Json };

/**
 * `309`: the per-file rule for a user settings file. Outside the sandbox a file that cannot be read is
 * `absent`. Inside it ENOENT proves nothing: it is `absent` only when the MAIN checkout's local settings list
 * the file (or a folder holding it) in `sandbox.filesystem.allowRead`; any other failure is `hidden`.
 */
export function readUserSettingsStates(mainDir: string, env: Env = process.env): UserSettingsState[] {
  const sandboxed = isSandboxed(env);
  const home = env.HOME || os.homedir();
  const main = readJsonOr(path.join(mainDir, ".claude", "settings.local.json")) as {
    sandbox?: { filesystem?: { allowRead?: unknown } };
  } | null;
  const allowRead = main?.sandbox?.filesystem?.allowRead;
  const allowed = (file: string) =>
    Array.isArray(allowRead) &&
    allowRead.some((raw) => {
      if (typeof raw !== "string" || !raw) return false;
      const e = expandHome(raw, home);
      return path.isAbsolute(e) && under(file, path.resolve(e));
    });
  return userSettingsFiles(env).map((file) => {
    let text: string;
    try {
      text = fs.readFileSync(file, "utf8");
    } catch (err) {
      if (!sandboxed) return { file, state: "absent", json: null };
      const code = (err as NodeJS.ErrnoException | null)?.code;
      const missing = code === "ENOENT" || code === "ENOTDIR";
      return { file, state: missing && allowed(file) ? "absent" : "hidden", json: null };
    }
    try {
      const v: unknown = JSON.parse(text);
      return { file, state: "read", json: v && typeof v === "object" ? (v as Record<string, unknown>) : null };
    } catch {
      return { file, state: "absent", json: null };
    }
  });
}

/**
 * `356`: how an installed-plugins record applies to the project in `projectDir`, or null when it does not:
 *   - `"project"`: a `project`- or `local`-scope record whose `projectPath` is `projectDir` (real paths).
 *   - `"main-checkout"`: a `project`-scope record whose `projectPath` is the main checkout of which `projectDir`
 *     is a linked worktree, verified by the worktree's `gitdir` back-pointer (`verifiedCheckouts`). Claude Code's
 *     docs: "plugins installed at project scope from the main checkout also load in worktrees of the same
 *     repository". A `local`-scope record of the main checkout does not count here (not confirmed in the docs).
 *   - `"user"`: a record that names no project scope (`user`, or no `scope` at all), for every project.
 * A `project` or `local` record for any other folder, or with no `projectPath`, never applies (null).
 */
export function installAppliesTo(
  record: { scope: string | null; projectPath: string | null },
  projectDir: string
): "project" | "main-checkout" | "user" | null {
  if (record.scope === null || record.scope === "user") return "user";
  if (record.projectPath === null || !path.isAbsolute(record.projectPath)) return null;
  const here = realPathOr(projectDir);
  const recorded = realPathOr(record.projectPath);
  if (recorded === here) return "project";
  if (record.scope !== "project") return null;
  const checkouts = verifiedCheckouts(recorded);
  if (!checkouts || checkouts[0]!.root !== recorded) return null;
  return checkouts.slice(1).some((c) => c.root === here) ? "main-checkout" : null;
}

const APPLIES_RANK = { project: 0, "main-checkout": 1, user: 2 } as const;

/**
 * The maestro install the record names for this project (`356`): the first record scoped to this project, else
 * the first project-scope record of its main checkout (when it is a linked worktree), else the first user-scope
 * record, else null. A record scoped to another project is never chosen, wherever it is listed
 * (`installAppliesTo`). "First" is record order (`maestroInstallEntries`).
 * `331`: read from Claude Code's config folder (CLAUDE_CONFIG_DIR when set), where the install really is; the
 * approval guard reads `~/.claude` only, on purpose (see `installedMaestro` in approval-guard.ts). Following the
 * variable here is safe because the copy it names is trusted only after `protectedPluginCopy` has checked that
 * no folder a sandboxed session can write holds it.
 */
function recordedInstall(projectDir: string, env: Env): RecordedInstall | null {
  let install: RecordedInstall | null = null;
  let rank: number = Number.POSITIVE_INFINITY;
  for (const e of maestroInstallEntries(userConfigDirs(env).configDir)) {
    if (e.installPath === null) continue;
    const applies = installAppliesTo(e, projectDir);
    if (applies === null || APPLIES_RANK[applies] >= rank) continue;
    rank = APPLIES_RANK[applies];
    install = { installPath: e.installPath, version: e.version, scope: e.scope, projectPath: e.projectPath };
  }
  return install;
}

interface RecordedInstall {
  installPath: string;
  version: string | null;
  /** `290`: the record's `scope` (`user`, `project`, `local`), when it names one. */
  scope: string | null;
  /** `290`: the project a `project` or `local` install is for. */
  projectPath: string | null;
}

export interface ProtectedCopy {
  /** The real path of the installed plugin's folder. */
  root: string;
  version: string | null;
  /** `290`: the recorded install's scope and project (an install for another project does not apply here). */
  scope?: string | null;
  projectPath?: string | null;
  /** `<root>/scripts/<name>` when it is a regular file at its own real path, else null. */
  script(name: string): string | null;
}

export interface NoProtectedCopy {
  why: string;
  /** `309`: user settings files the sandbox hides (fail closed). */
  hidden?: string[];
  /** The recorded install's folder, when there is one (for the opt-in command a refusal prints). */
  installRoot?: string;
}

export interface ProtectedCopyOptions {
  /** A task worktree whose session the copy must also be safe from (prepare). Default: the main checkout only. */
  worktree?: string;
  /** The worktree's local settings as prepare is about to write them (default: read from disk). */
  localSettings?: unknown;
  env?: Env;
}

/** One sandboxed session `sandboxWritableRoots` counts: its folder and, when given, its local settings. */
export interface SandboxSession {
  /** The session's checkout (a real path). */
  dir: string;
  /** Its `.claude/settings.local.json` as it will be (prepare); undefined reads it from disk. */
  local?: unknown;
}

/**
 * `331`: THE list of folders a sandboxed session of `sessions` can write (or rename into), for both
 * `protectedPluginCopy` and a pinned run (`sessionWritableRoots`), so the two can never drift apart. Per session:
 * `workerWritableRoots` over every settings file that grants it writes (the user files, its own `settings.json`
 * and `settings.local.json`, main's `settings.local.json`, which Claude Code merges into a worktree session
 * (`291`), and the managed settings), plus the folder holding it. Then `/tmp/claude-<uid>` (the sandbox's own
 * temp folder, whatever TMPDIR says). `{ hidden }` (fail closed) when the sandbox hides a user settings file: a
 * grant in it cannot be ruled out.
 */
export function sandboxWritableRoots(
  main: string,
  sessions: readonly SandboxSession[],
  env: Env = process.env
): { roots: string[] } | { hidden: string[] } {
  const user = readUserSettingsStates(main, env);
  const hidden = user.filter((f) => f.state === "hidden").map((f) => f.file);
  if (hidden.length > 0) return { hidden };
  const userJson = user.map((f) => f.json);
  const mainLocal = readJsonOr(path.join(main, ".claude", "settings.local.json"));
  const managed = MANAGED_SETTINGS_DIRS.flatMap(managedSettingsIn);
  const uid = typeof process.getuid === "function" ? process.getuid() : null;
  const roots = uid === null ? [] : [`/tmp/claude-${uid}`, `/private/tmp/claude-${uid}`].map(realPathOr);
  for (const s of sessions) {
    const list = [
      ...userJson,
      readJsonOr(path.join(s.dir, ".claude", "settings.json")),
      s.local !== undefined ? s.local : readJsonOr(path.join(s.dir, ".claude", "settings.local.json")),
      mainLocal,
      ...managed,
    ];
    roots.push(...workerWritableRoots(s.dir, list, env), realPathOr(path.dirname(s.dir)));
  }
  return { roots };
}

/**
 * The installed maestro plugin's folder, when no folder a sandboxed session of `projectDir` (or of `worktree`)
 * can write or rename into holds it; otherwise why not. Fails closed on hidden user settings.
 */
export function protectedPluginCopy(
  projectDir: string,
  opts: ProtectedCopyOptions = {}
): ProtectedCopy | NoProtectedCopy {
  const env = opts.env ?? process.env;
  const install = recordedInstall(projectDir, env);
  if (!install) {
    // `356`: a record scoped to another project never applies here; name it so the reason is not "none".
    const other = maestroInstallEntries(userConfigDirs(env).configDir).find((e) => e.installPath !== null);
    if (other)
      return {
        why: `the maestro plugin is not installed for this project (installed_plugins.json names only a ${other.scope}-scope install for ${other.projectPath ?? "another project"})`,
      };
    return { why: "the maestro plugin is not installed on this machine (installed_plugins.json names none)" };
  }
  const root = realPathOr(install.installPath);
  // `319`: a copy too old for the pinned commands counts as none, so every consumer takes the no-copy path.
  const tooOld = tooOldForPinnedCommands(install.version);
  if (tooOld) return { why: tooOld, installRoot: root };
  let st: fs.Stats | null = null;
  try {
    st = fs.lstatSync(path.join(root, "scripts"));
  } catch {
    st = null;
  }
  if (!st || !st.isDirectory())
    return {
      why: `the installed maestro plugin (${install.version ?? root}) has no scripts folder; update the plugin`,
      installRoot: root,
    };
  const main = realPathOr(projectDir);
  const sessions: SandboxSession[] = [{ dir: main }];
  if (opts.worktree) sessions.push({ dir: realPathOr(opts.worktree), local: opts.localSettings });
  const writable = sandboxWritableRoots(main, sessions, env);
  if ("hidden" in writable) {
    const { hidden } = writable;
    return {
      hidden,
      installRoot: root,
      why: `the sandbox hides the user settings file${hidden.length > 1 ? "s" : ""} ${hidden.join(", ")}, so a write grant there that covers ${root} cannot be ruled out`,
    };
  }
  const { roots } = writable;
  // Either way round: a writable root inside the install folder makes the files under it session-writable too.
  const holder = roots.find((r) => under(root, r));
  if (holder)
    return {
      why: `${root} lies inside ${holder}, which the worker can write (or rename into), as can any sandboxed session`,
      installRoot: root,
    };
  const inner = roots.find((r) => under(r, root));
  if (inner)
    return {
      why: `${inner}, which the worker can write, lies inside the installed plugin ${root}, as can any sandboxed session`,
      installRoot: root,
    };
  return {
    root,
    version: install.version,
    scope: install.scope,
    projectPath: install.projectPath,
    script(name: string) {
      const file = path.join(root, "scripts", name);
      try {
        const s = fs.lstatSync(file);
        return s.isFile() && realPathOr(file) === file ? file : null;
      } catch {
        return null;
      }
    },
  };
}

export function isProtectedCopy(c: ProtectedCopy | NoProtectedCopy): c is ProtectedCopy {
  return "root" in c;
}

function entryText(copy: ProtectedCopy, id: PrintableId, main: string): string | null {
  const shape = ENTRY_SHAPE[id];
  const file = copy.script(shape.script);
  if (!file) return null;
  const pinned = shape.pinned(shellWord(main));
  return `node ${shellWord(file)} ${pinned}`;
}

export interface ExcludedEntry {
  id: ExcludedId;
  value: string;
  why: string;
}

const ENTRY_WHY: Record<ExcludedId, string> = {
  render: "the orchestrator render writes .claude/skills, which the sandbox refuses",
  worktree: "creating a task worktree writes git's worktree folders",
  "worker-worktree": "preparing a worker's worktree writes git's worktree folders and its local settings",
  "freeform-check": "a freeform run's worktree check reads git's worktree folders",
  "docker-merge": "a Docker worker's merge (git only) moves the default branch",
  "agent-forks-update": "updating a forked agent writes .claude/agents",
  "report-reconcile":
    "the report reconcile opens the global report store under ~/.claude and writes .claude/reports and maestro.json",
  approve: "the manager's approval record is written under ~/.config/maestro",
  "approval-escalate": "the manager's escalation is written under ~/.config/maestro",
  "approval-check": "the approval check reads the signing key under ~/.config/maestro",
  "finish-worker": "removing a merged worker's task worktree (git only) writes git's worktree folders",
  "worker-image": "building the worker image (from committed inputs only) needs the Docker daemon",
  "worker-prune":
    "removing this project's superseded worker images and stopped worker containers needs the Docker daemon",
  install: "a re-install writes .claude/settings.json and .claude/skills",
};

/**
 * Every sandbox exclusion maestro writes for `projectDir`. With no protected copy there are none, and
 * `needBang` lists the ids whose commands the user runs with `!` instead.
 */
export function excludedCommands(
  projectDir: string,
  opts: { env?: Env } = {}
): { entries: ExcludedEntry[]; needBang: ExcludedId[]; why: string | null; copy: ProtectedCopy | NoProtectedCopy } {
  const copy = protectedPluginCopy(projectDir, { env: opts.env });
  if (!isProtectedCopy(copy)) return { entries: [], needBang: [...EXCLUDED_IDS], why: copy.why, copy };
  const main = realPathOr(projectDir);
  const entries: ExcludedEntry[] = [];
  const needBang: ExcludedId[] = [];
  for (const id of EXCLUDED_IDS) {
    const text = entryText(copy, id, main);
    if (!text) {
      needBang.push(id);
      continue;
    }
    entries.push({ id, value: ENTRY_SHAPE[id].any ? `${text} *` : text, why: ENTRY_WHY[id] });
  }
  return {
    entries,
    needBang,
    why: needBang.length ? "the installed plugin lacks some scripts; update it" : null,
    copy,
  };
}

/**
 * The exact command for `id`, as skills and messages print it: `node <protected copy>/scripts/<script> <pinned
 * args>`; the caller appends the arguments the `*` stands for. Prefixed `! ` (the user runs it on the host) when
 * the entry is not in main's settings.local.json, or for the host merge and rebase (never excluded). Null with
 * `why` when there is no protected copy (the caller then names the project copy and the `!`).
 */
export function excludedCommandText(
  projectDir: string,
  id: PrintableId,
  opts: { env?: Env } = {}
): { text: string; inEffect: boolean } | { text: null; why: string } {
  const copy = protectedPluginCopy(projectDir, { env: opts.env });
  if (!isProtectedCopy(copy)) return { text: null, why: copy.why };
  const main = realPathOr(projectDir);
  const text = entryText(copy, id, main);
  if (!text) return { text: null, why: `the installed plugin has no ${ENTRY_SHAPE[id].script}; update it` };
  if ((HOST_ONLY_IDS as readonly string[]).includes(id) || (USER_RUN_IDS as readonly string[]).includes(id))
    return { text: `! ${text}`, inEffect: false };
  const value = ENTRY_SHAPE[id].any ? `${text} *` : text;
  const local = readJsonOr(path.join(main, ".claude", "settings.local.json")) as {
    sandbox?: { excludedCommands?: unknown };
  } | null;
  const list = local?.sandbox?.excludedCommands;
  const inEffect = Array.isArray(list) && list.includes(value);
  return { text: inEffect ? text : `! ${text}`, inEffect };
}

/** The sandbox-allow `--print` form for a missing copy: the project copy, which runs only with `!`. */
export function unprotectedCommandText(id: PrintableId, projectDir: string): string {
  const shape = ENTRY_SHAPE[id];
  const file = path.join(projectDir, ".claude", "scripts", shape.script);
  // The installer and uninstaller have no project copy: the plugin's own script, which the user runs with `!`.
  if (id === "install" || id === "uninstall")
    return `! node \${CLAUDE_PLUGIN_ROOT}/scripts/${shape.script} ${shellWord(projectDir)}`;
  return `! node ${shellWord(file)} ${shape.pinned(shellWord(projectDir))}`;
}

/**
 * `319`: the file a plugin script prints into a command the user runs with `!` (its own `applyCommand`, a
 * re-check): `script` in the protected installed copy when there is one, else `fallback` (the running script's
 * own path, the no-copy path) with `why`. A plugin installed from a `directory` marketplace runs its skills'
 * `${CLAUDE_PLUGIN_ROOT}` commands from the marketplace source folder, which a sandboxed session can write, so a
 * script's own path is never the protected one by itself. Never throws.
 */
export function protectedScriptOr(
  projectDir: string,
  script: string,
  fallback: string,
  opts: { env?: Env } = {}
): { file: string; protected: true; why: null } | { file: string; protected: false; why: string } {
  try {
    const copy = protectedPluginCopy(projectDir, { env: opts.env });
    if (!isProtectedCopy(copy)) return { file: fallback, protected: false, why: copy.why };
    const file = copy.script(script);
    if (!file) return { file: fallback, protected: false, why: `the installed plugin has no ${script}; update it` };
    return { file, protected: true, why: null };
  } catch (err) {
    return { file: fallback, protected: false, why: `the installed plugin could not be checked: ${String(err)}` };
  }
}

/**
 * `324`: the ids a Docker worker runs itself. Its own worktree check and the freeform check act only on the
 * worker's checkout; every other id (an approval, a host step) stays the text printed on the host.
 */
const WORKER_RUNS_ITSELF: readonly PrintableId[] = ["worktree", "freeform-check"];

/**
 * `324`: in a Docker worker (`MAESTRO_WORKER_RUNTIME=docker`), the plain command (no `! `) for `worktree` and
 * `freeform-check`: the main checkout's own `.claude/scripts` copy (the project runtime's version, not the
 * image's plugin), pinned with `--project <main>`. The container's sandbox is off and the host's exclusion list
 * never names the image's plugin path, so the host form would always be a `! ` line the user cannot run for
 * the worker. Null for every other id and outside a Docker worker.
 */
function workerRunsItself(projectDir: string, id: PrintableId, env: Env): string | null {
  if (!isContainerWorker(env) || !WORKER_RUNS_ITSELF.includes(id)) return null;
  const main = realPathOr(projectDir);
  const file = path.join(main, ".claude", "scripts", ENTRY_SHAPE[id].script);
  return `node ${shellWord(file)} ${ENTRY_SHAPE[id].pinned(shellWord(main))}`;
}

/**
 * The command a session or the user runs for `id`, with `args` appended: in a Docker worker, `worktree` and
 * `freeform-check` run the project copy (`workerRunsItself`); otherwise the protected copy's command
 * (`excludedCommandText`), else the project copy's, which runs only with `!`. Never throws.
 */
export function protectedCommandFor(projectDir: string, id: PrintableId, args = "", opts: { env?: Env } = {}): string {
  return protectedCommandWithWhy(projectDir, id, args, opts).text;
}

/**
 * `319`: `protectedCommandFor` plus the reason it fell back to the project copy (`why`, null when the protected
 * installed copy is named), so a caller that prints the line can also say why, e.g. that the installed plugin is
 * too old and must be updated. Never throws.
 */
export function protectedCommandWithWhy(
  projectDir: string,
  id: PrintableId,
  args = "",
  opts: { env?: Env } = {}
): { text: string; why: string | null } {
  let text: string;
  let why: string | null = null;
  try {
    const own = workerRunsItself(projectDir, id, opts.env ?? process.env);
    if (own !== null) return { text: args ? `${own} ${args}` : own, why: null };
    const found = excludedCommandText(projectDir, id, opts);
    if (found.text === null) why = found.why;
    text = found.text ?? unprotectedCommandText(id, projectDir);
  } catch (err) {
    why = `the installed plugin copy could not be read (${err instanceof Error ? err.message : String(err)})`;
    text = unprotectedCommandText(id, projectDir);
  }
  return { text: args ? `${text} ${args}` : text, why };
}

/**
 * Where a message that cannot know the machine's plugin path sends a session for an excluded command:
 * this prints the exact text (`maestro-task-status.cjs excluded <id> [args]`), absolute and pinned to the
 * project, with `args` appended.
 */
export function excludedCommandHint(id: PrintableId, args = ""): string {
  return `node .claude/scripts/maestro-task-status.cjs excluded ${id}${args ? ` ${args}` : ""}`;
}

// ── a pinned excluded run (`hardenExcludedRun`) ─────────────────────────────────────────────

/** A git runner: argv after `git`, the folder to run in, the environment. Returns stdout, or null on failure. */
export type GitRun = (args: string[], cwd: string, env: Env) => string | null;

/** The transports a pinned run allows: git's own, none of which runs a program the repository names. */
const SAFE_PROTOCOLS = ["file", "git", "ssh", "http", "https"];

/** Git settings that run a program, set to a value that runs nothing (command-scope config wins over every file). */
const GIT_FIXED: [string, string][] = [
  ["core.hooksPath", "/dev/null"],
  ["core.fsmonitor", "false"],
  ["core.pager", "cat"],
  ["core.editor", "true"],
  ["sequence.editor", "true"],
  ["core.sshCommand", "false"],
  ["core.askPass", ""],
  ["core.alternateRefsCommand", ""],
  ["credential.helper", ""],
  ["diff.external", ""],
  ["gpg.program", "false"],
  ["commit.gpgSign", "false"],
  ["tag.gpgSign", "false"],
  ["merge.verifySignatures", "false"],
  ["protocol.ext.allow", "never"],
  // A remote helper (`<name>::<url>`) runs `git-remote-<name>` from PATH, which can hold a folder the session
  // writes: only git's own transports are allowed (`programOverrides` turns a repo's protocol.<name>.allow off).
  ["protocol.allow", "never"],
  ...SAFE_PROTOCOLS.map((p): [string, string] => [`protocol.${p}.allow`, "always"]),
  ["uploadpack.packObjectsHook", ""],
  ["interactive.diffFilter", ""],
];

/**
 * The overrides for the filter, merge and diff drivers `configNames` (the keys `git config --name-only
 * --get-regexp` printed) defines. A filter gets empty clean, smudge and process and is no longer required (an
 * empty value runs nothing: checked against git); a merge driver becomes `false`, so the merge stops on a
 * conflict instead of running it; a diff driver's textconv and command are emptied. Git LFS and any other
 * filter therefore do not run in an excluded command.
 */
export function driverOverrides(configNames: readonly string[]): [string, string][] {
  const out: [string, string][] = [];
  const seen = new Set<string>();
  for (const key of configNames) {
    const m = /^(filter|merge|diff)\.(.+)\.([^.]+)$/i.exec(key.trim());
    if (!m) continue;
    const kind = m[1]!.toLowerCase();
    const name = m[2]!;
    const id = `${kind}.${name}`;
    if (seen.has(id)) continue;
    seen.add(id);
    if (kind === "filter")
      out.push([`${id}.clean`, ""], [`${id}.smudge`, ""], [`${id}.process`, ""], [`${id}.required`, "false"]);
    else if (kind === "merge") out.push([`${id}.driver`, "false"]);
    else out.push([`${id}.textconv`, ""], [`${id}.command`, ""]);
  }
  return out;
}

/** The last segment of a config key that names a program to run (`*.helper`, `*.cmd`, `gpg.ssh.program`, ...). */
const PROGRAM_SEGMENT = /^(?:[a-z0-9]*(?:helper|command|cmd|program)|driver|textconv|clean|smudge|process)$/i;
/** Keys git reads first-wins (a later command-scope value cannot replace them): set, the call is refused. */
const FIRST_WINS = /^remote\..+\.(?:uploadpack|receivepack|vcs)$/i;

/**
 * The overrides that turn off every key in `configNames` (the keys `git config --name-only --list` printed)
 * that can run a program, chosen by pattern, not by name: the drivers (`driverOverrides`); any key whose
 * last segment is `helper`, `command`, `cmd`, `program` (or ends in one of them), `driver`, `textconv`,
 * `clean`, `smudge` or `process` (`credential.<url>.helper`, `hook.<n>.command`, `mergetool.<t>.cmd`,
 * `gpg.ssh.program`, ...); every `alias.*` (emptied: git then runs no alias); every `pager.*` (`false`); every
 * `protocol.<name>.allow` outside git's own transports (`never`). A key git reads first-wins
 * (`remote.<n>.uploadpack`, `receivepack`, `vcs`) cannot be replaced from the command scope: `refused` names it.
 * `core.gitProxy` is first-match too; the pinned environment's empty GIT_PROXY_COMMAND turns it off.
 */
export function programOverrides(configNames: readonly string[]): {
  pairs: [string, string][];
  refused: string | null;
} {
  const pairs = driverOverrides(configNames);
  const seen = new Set(pairs.map(([k]) => k.toLowerCase()));
  const add = (k: string, v: string) => {
    if (seen.has(k.toLowerCase())) return;
    seen.add(k.toLowerCase());
    pairs.push([k, v]);
  };
  for (const raw of configNames) {
    const key = raw.trim();
    if (!key) continue;
    if (FIRST_WINS.test(key)) return { pairs, refused: key };
    const last = key.slice(key.lastIndexOf(".") + 1);
    const lower = key.toLowerCase();
    if (lower.startsWith("alias.")) add(key, "");
    else if (lower.startsWith("pager.")) add(key, "false");
    else if (/^protocol\.[^.]+\.allow$/.test(lower)) {
      if (!SAFE_PROTOCOLS.includes(lower.split(".")[1]!)) add(key, "never");
    } else if (PROGRAM_SEGMENT.test(last)) add(key, /^(?:driver|[a-z0-9]*program)$/i.test(last) ? "false" : "");
  }
  return { pairs, refused: null };
}

/**
 * `432`: the environment the installers give a git (or a program that runs git, such as the secret scan) they
 * start themselves: the same fixed hardening `pinInstallerGit` applies, hooks off included.
 */
export function installerGitEnv(env: Env): Env {
  return safeGitEnv(env, GIT_FIXED);
}

/** `env` without any GIT_* variable, with `pairs` set as command-scope git config. */
export function safeGitEnv(env: Env, pairs: readonly [string, string][]): Env {
  const out: Env = {};
  for (const [k, v] of Object.entries(env)) if (!/^GIT_/i.test(k)) out[k] = v;
  // core.gitProxy is first-match (a command-scope value cannot replace it); an empty GIT_PROXY_COMMAND wins over it.
  out.GIT_PROXY_COMMAND = "";
  out.GIT_CONFIG_COUNT = String(pairs.length);
  pairs.forEach(([k, v], i) => {
    out[`GIT_CONFIG_KEY_${i}`] = k;
    out[`GIT_CONFIG_VALUE_${i}`] = v;
  });
  out.GIT_TERMINAL_PROMPT = "0";
  return out;
}

/**
 * A checkout a pinned run may run git in, with the git folder git must use for it. Never found by git's own
 * search from a folder: a `.git` a session planted in a subfolder (or a worktree's `.git` file repointed) is
 * never read.
 */
export interface VerifiedCheckout {
  /** The work tree's real path. */
  root: string;
  /** Its git folder: main's `.git` folder, or a worktree's admin folder in main's `.git/worktrees`. */
  gitDir: string;
}

/** A git folder that cannot exist (`/dev/null` is not a folder): git outside every verified checkout finds no repository. */
export const NO_REPOSITORY = "/dev/null/no-repository";

/**
 * The checkouts a run pinned to `main` may run git in: main's work tree (the first folder from `main` up whose
 * `.git` is a real folder; any other `.git` on the way refuses) and every worktree main's own admin folders
 * name by their `gitdir` back-pointer. Null when main has no git folder of its own. Read afresh by each git
 * call, so a worktree the run itself adds is known to the next call.
 */
export function verifiedCheckouts(main: string): VerifiedCheckout[] | null {
  let top: string | null = null;
  for (let d = realPathOr(main); ; d = path.dirname(d)) {
    let st: fs.Stats | null = null;
    try {
      st = fs.lstatSync(path.join(d, ".git"));
    } catch {
      st = null;
    }
    if (st) {
      if (!st.isDirectory()) return null;
      top = d;
      break;
    }
    if (path.dirname(d) === d) return null;
  }
  const common = path.join(top, ".git");
  // A `.git` folder holding `commondir` is a linked git folder whose objects, refs and config live elsewhere.
  if (fs.existsSync(path.join(common, "commondir"))) return null;
  const realCommon = realPathOr(common);
  const out: VerifiedCheckout[] = [{ root: top, gitDir: common }];
  let admins: string[] = [];
  try {
    admins = fs.readdirSync(path.join(common, "worktrees"));
  } catch {
    admins = [];
  }
  for (const name of admins) {
    const admin = path.join(common, "worktrees", name);
    try {
      if (!fs.lstatSync(admin).isDirectory()) continue; // a link to a folder elsewhere is not main's
    } catch {
      continue;
    }
    // Its `commondir` (git's own: `../..`) must lead back to main's `.git`, or git would read another
    // repository's config, refs and hooks for it. Absent means the admin folder is its own common folder:
    // also not main's, so refused.
    let commondir = "";
    try {
      commondir = fs.readFileSync(path.join(admin, "commondir"), "utf8").trim();
    } catch {
      continue;
    }
    if (!commondir || realPathOr(path.resolve(admin, commondir)) !== realCommon) continue;
    let pointer = "";
    try {
      pointer = fs.readFileSync(path.join(admin, "gitdir"), "utf8").trim();
    } catch {
      continue;
    }
    if (!path.isAbsolute(pointer) || path.basename(pointer) !== ".git") continue;
    // Two-way: the pointer is the session's to write, so its folder's `.git` must be a regular file naming
    // this very admin folder back.
    const dotGit = path.join(path.dirname(pointer), ".git");
    try {
      if (!fs.lstatSync(dotGit).isFile()) continue;
      const m = /^gitdir:\s*(.+?)\s*$/m.exec(fs.readFileSync(dotGit, "utf8"));
      if (!m || realPathOr(path.resolve(path.dirname(dotGit), m[1]!)) !== realPathOr(admin)) continue;
    } catch {
      continue;
    }
    out.push({ root: realPathOr(path.dirname(pointer)), gitDir: admin });
  }
  // A worktree root that is, or holds, main or another checkout would hand its work tree to folders the run
  // never verified: drop every such root (both, when two name each other's folders).
  const nested = (c: VerifiedCheckout) => out.some((o) => o !== c && under(o.root, c.root)) || under(top, c.root);
  return [out[0]!, ...out.slice(1).filter((c) => !nested(c))];
}

/** The verified checkout holding `dir` (the deepest one), or null. */
export function checkoutHolding(checkouts: readonly VerifiedCheckout[], dir: string): VerifiedCheckout | null {
  const real = realPathOr(dir);
  let hit: VerifiedCheckout | null = null;
  for (const c of checkouts) if (under(real, c.root) && (!hit || c.root.length > hit.root.length)) hit = c;
  return hit;
}

/**
 * The folder a git command acts from: `cwd`, then each leading `-C <dir>` in turn (relative to the one before),
 * as git reads them. Stops at the subcommand.
 */
export function gitActsFrom(args: readonly string[], cwd: string): string {
  let dir = path.resolve(cwd);
  for (let i = 0; i < args.length; i++) {
    const a = args[i]!;
    if (a === "-C" && typeof args[i + 1] === "string") {
      dir = path.resolve(dir, args[i + 1]!);
      i++;
    } else if (a === "-c" || a === "--exec-path" || a === "--namespace" || a === "--config-env") i++;
    else if (!a.startsWith("-")) break;
  }
  return dir;
}

/**
 * The `-c` settings a pinned git call may carry: the runtime's own (`-c diff.relative=false` in landing and
 * epic-boundary, the hooks and fsmonitor off in the worktree runners, `core.editor=true` in the rebase
 * command's `rebase --continue`). Each one runs no program but the fixed no-op `true`.
 */
const SAFE_CLI_CONFIG =
  /^(?:diff\.relative=(?:true|false)|core\.hooksPath=\/dev\/null|core\.fsmonitor=false|core\.editor=true)$/;

/** Global flags a pinned git call may carry: none of them reads config, a program or a folder. */
const SAFE_GIT_FLAGS = new Set(["--no-pager", "--no-optional-locks", "--literal-pathspecs"]);

/**
 * The git commands a pinned run runs: built-ins (git resolves a built-in before an alias, so no alias runs)
 * that run no program the repository's config names beyond what the hardening turns off. Not listed, so
 * refused: any alias or external `git-<name>` (`git lfs`), `help` (help.browser), `submodule`
 * (submodule.<n>.update=!cmd), `bisect`, `difftool`, `mergetool`, `filter-branch`, `credential`, `daemon`,
 * `instaweb`, `send-email`, `upload-pack`, `receive-pack`, `remote-*`, `shell`.
 */
const GIT_COMMANDS = new Set([
  "add",
  "apply",
  "blame",
  "branch",
  "cat-file",
  "check-attr",
  "check-ignore",
  "check-ref-format",
  "checkout",
  "checkout-index",
  "cherry",
  "cherry-pick",
  "clean",
  "clone",
  "commit",
  "commit-tree",
  "config",
  "count-objects",
  "describe",
  "diff",
  "diff-files",
  "diff-index",
  "diff-tree",
  "fetch",
  "for-each-ref",
  "format-patch",
  "fsck",
  "gc",
  "grep",
  "hash-object",
  "init",
  "log",
  "ls-files",
  "ls-remote",
  "ls-tree",
  "merge",
  "merge-base",
  "merge-file",
  "merge-tree",
  "mktree",
  "mv",
  "name-rev",
  "notes",
  "prune",
  "pull",
  "push",
  "read-tree",
  "rebase",
  "reflog",
  "remote",
  "repack",
  "replace",
  "rerere",
  "reset",
  "restore",
  "rev-list",
  "rev-parse",
  "revert",
  "rm",
  "shortlog",
  "show",
  "show-ref",
  "sparse-checkout",
  "stash",
  "status",
  "stripspace",
  "switch",
  "symbolic-ref",
  "tag",
  "update-index",
  "update-ref",
  "var",
  "verify-commit",
  "version",
  "worktree",
  "write-tree",
]);

/** What git's options before the subcommand say, for a pinned run. */
export interface GitGlobalOptions {
  /** The first option outside the allowlist, or null. */
  refused: string | null;
  /** The subcommand (the first word after the options), or null when there is none. */
  command?: string | null;
  /** `--git-dir` and `--work-tree`, given together (resolved from the folder git acts from), or null. */
  location: { gitDir: string; workTree: string } | null;
}

/**
 * Reads git's options before the subcommand in `args` (run from `cwd`) against an allowlist: `-C <dir>`,
 * `--no-pager`, `--no-optional-locks`, `--literal-pathspecs`, `-c` with exactly a `SAFE_CLI_CONFIG` setting, and
 * the pair `--git-dir` + `--work-tree` (one without the other refuses; the pair must then name a verified
 * checkout, which the pinned run checks). Anything else is refused: `-c <any other>`, `--config-env`,
 * `--exec-path`, `--namespace`, `--super-prefix`, `--bare`, `--help`, ... Command-line config is read after the
 * pinned hardening and wins over it, so it could turn back on any setting that runs a program.
 */
export function gitGlobalOptions(args: readonly string[], cwd: string): GitGlobalOptions {
  let gitDir: string | null = null;
  let workTree: string | null = null;
  let command: string | null = null;
  const no = (refused: string): GitGlobalOptions => ({ refused, location: null });
  for (let i = 0; i < args.length; i++) {
    const a = args[i]!;
    if (!a.startsWith("-")) {
      command = a;
      break;
    }
    const v = args[i + 1];
    if (a === "-C") {
      if (typeof v !== "string") return no(a);
      i++;
    } else if (a === "-c") {
      if (typeof v !== "string" || !SAFE_CLI_CONFIG.test(v)) return no(`-c ${v ?? ""}`.trim());
      i++;
    } else if (SAFE_GIT_FLAGS.has(a)) continue;
    else if (/^--(?:git-dir|work-tree)=./.test(a)) {
      if (a.startsWith("--git-dir=")) gitDir = a.slice("--git-dir=".length);
      else workTree = a.slice("--work-tree=".length);
    } else if ((a === "--git-dir" || a === "--work-tree") && typeof v === "string") {
      if (a === "--git-dir") gitDir = v;
      else workTree = v;
      i++;
    } else return no(a);
  }
  if ((gitDir === null) !== (workTree === null)) return no(gitDir !== null ? "--git-dir" : "--work-tree");
  const from = gitActsFrom(args, cwd);
  return {
    refused: null,
    command,
    location:
      gitDir !== null && workTree !== null
        ? { gitDir: path.resolve(from, gitDir), workTree: path.resolve(from, workTree) }
        : null,
  };
}

/** The refusal for git `option` (`gitGlobalOptions`). */
function gitOptionRefusal(option: string): GitSpawnPlan {
  return {
    kind: "refuse",
    why: `git with \`${option}\` is not run: a pinned run allows only -C, --no-pager, --no-optional-locks, --literal-pathspecs and its own -c settings before the subcommand (config on git's command line would override the settings that keep git from running programs)`,
  };
}

/** The refusal for git with a command outside `GIT_COMMANDS` (an alias, an external command, none). */
function gitCommandRefusal(command: string | null | undefined): GitSpawnPlan | null {
  if (command && GIT_COMMANDS.has(command)) return null;
  return {
    kind: "refuse",
    why: command
      ? `git \`${command}\` is not run: a pinned run runs only git's own built-in commands it lists, never an alias or an external git command`
      : "git without a command is not run in a pinned run",
  };
}

/** The plan for git with `args` run from `dir`: refused outside the allowlist, else pinned. */
function gitArgsPlan(args: readonly string[], dir: string): GitSpawnPlan {
  const opts = gitGlobalOptions(args, dir);
  if (opts.refused !== null) return gitOptionRefusal(opts.refused);
  const cmd = gitCommandRefusal(opts.command);
  if (cmd) return cmd;
  const acts = gitActsFrom(args, dir);
  return opts.location ? { kind: "pin", dir: acts, location: opts.location } : { kind: "pin", dir: acts };
}

function configPairs(env: Env): [string, string][] {
  const n = Number(env.GIT_CONFIG_COUNT) || 0;
  const out: [string, string][] = [];
  for (let i = 0; i < n; i++) out.push([env[`GIT_CONFIG_KEY_${i}`] ?? "", env[`GIT_CONFIG_VALUE_${i}`] ?? ""]);
  return out;
}

/**
 * `hardened`'s command-scope settings, appended after any `env` already holds (the last value of a key wins),
 * unless `env` already starts with them. A caller's own environment never drops the hardening.
 */
function appendHardening(env: Env, hardened: Env): void {
  const want = configPairs(hardened);
  const have = configPairs(env);
  if (want.every(([k, v], i) => have[i]?.[0] === k && have[i]?.[1] === v)) return;
  want.forEach(([k, v], i) => {
    env[`GIT_CONFIG_KEY_${have.length + i}`] = k;
    env[`GIT_CONFIG_VALUE_${have.length + i}`] = v;
  });
  env.GIT_CONFIG_COUNT = String(have.length + want.length);
  env.GIT_TERMINAL_PROMPT = "0";
}

/**
 * The caller's `GIT_*` variables a pinned git call keeps: identity, the index file and prompts, none of which
 * runs a program or moves the git folder. Every other one is dropped, among them `GIT_CONFIG_PARAMETERS`,
 * `GIT_CONFIG_COUNT`/`_KEY_*`/`_VALUE_*` (command-line config, which would win over the hardening),
 * `GIT_CONFIG_GLOBAL`/`_SYSTEM`, `GIT_EXEC_PATH`, `GIT_SSH_COMMAND`, `GIT_EXTERNAL_DIFF`, `GIT_PAGER` and
 * `GIT_EDITOR`.
 */
const CALLER_GIT_KEPT =
  /^GIT_(?:INDEX_FILE|(?:AUTHOR|COMMITTER)_(?:NAME|EMAIL|DATE)|TERMINAL_PROMPT|OPTIONAL_LOCKS|REFLOG_ACTION|MERGE_AUTOEDIT)$/;

/**
 * The environment for one git call of a pinned run acting from `dir`: GIT_DIR and GIT_WORK_TREE of the
 * verified checkout holding `dir` (outside all of them: `NO_REPOSITORY`, so git finds none), whatever the
 * caller set for them, and `hardened`'s settings as the only command-scope config. Of the caller's `GIT_*`
 * variables only `CALLER_GIT_KEPT` stays; any other variable of the caller's is kept.
 */
export function pinnedGitEnv(
  checkouts: readonly VerifiedCheckout[],
  dir: string,
  env: Env,
  hardened: Env,
  git?: GitRun,
  scratch?: string
): Env {
  const out: Env = {};
  for (const [k, v] of Object.entries(env)) if (!/^GIT_/i.test(k) || CALLER_GIT_KEPT.test(k)) out[k] = v;
  const hit = checkoutHolding(checkouts, dir);
  // With a runner, the drivers are listed for this checkout now, from the config this very call will read
  // (its admin folder's config.worktree included), not once at the start of the run.
  const listed = hit && git ? hardenedGitConfig(hit, hardened, git) : { env: hardened };
  if (listed?.refused !== undefined) throw new PinnedRefusal(listed.refused);
  const own = listed?.env ?? null;
  appendHardening(out, own ?? hardened);
  out.GIT_PROXY_COMMAND = "";
  if (hit && own) {
    out.GIT_DIR = hit.gitDir;
    out.GIT_WORK_TREE = hit.root;
    if (scratch !== undefined) {
      // `212`'s merge preview: new objects go to the run's own scratch folder; the repository's objects
      // (main's, which every worktree shares) are only an alternate, which git only reads.
      const why = scratchObjectsRefusal(scratch, checkouts, process.env);
      if (why) throw new PinnedRefusal(why);
      out.GIT_OBJECT_DIRECTORY = scratch;
      out.GIT_ALTERNATE_OBJECT_DIRECTORIES = path.join(checkouts[0]!.gitDir, "objects");
    }
  } else out.GIT_DIR = NO_REPOSITORY; // outside every checkout, or a config git could not list: no repository
  return out;
}

/**
 * The spawn option naming the scratch object folder of a `212` merge preview (`scratchGitFor`). A symbol, so
 * only code in this process sets it: a caller's `GIT_OBJECT_DIRECTORY` is dropped like every other `GIT_*`.
 */
export const SCRATCH_OBJECTS: unique symbol = Symbol.for("maestro.pinned-run.scratch-objects") as never;

/**
 * Every folder a sandboxed session of the run's checkouts (main and each verified worktree) can write, from
 * the same settings `protectedPluginCopy` reads, plus `/tmp/claude-<uid>` (the sandbox's own temp folder,
 * whatever TMPDIR says). Null when the sandbox hides a user settings file: a grant in it cannot be ruled out.
 */
function sessionWritableRoots(checkouts: readonly VerifiedCheckout[], env: Env): string[] | null {
  const main = checkouts[0]?.root;
  if (!main) return null;
  const writable = sandboxWritableRoots(
    main,
    checkouts.map((c) => ({ dir: c.root })),
    env
  );
  return "hidden" in writable ? null : writable.roots;
}

/**
 * Why `real` (a real path) is in a folder a sandboxed session can write, or null. `339`: exported so the pinned
 * image build refuses a plugin or marketplace folder it would copy into the build context from such a folder.
 */
export function writableHolder(real: string, checkouts: readonly VerifiedCheckout[], env: Env): string | null {
  const roots = sessionWritableRoots(checkouts, env);
  if (!roots) return "the sandbox hides a user settings file, so a write grant over it cannot be ruled out";
  const holder = roots.find((r) => under(real, r));
  return holder ? `it is inside ${holder}, which a sandboxed session can write` : null;
}

/**
 * Why `dir` cannot be a pinned call's scratch object folder, or null. Git writes objects into it and reads
 * every file in it (an `info/alternates`, a loose object, a fan-out folder that is a link) unverified, so no
 * sandboxed session may write in it: a real folder (no link), owned by this process's user, mode 0700, outside
 * every folder a session of the run's checkouts can write (TMPDIR included) and outside every git folder.
 */
function scratchObjectsRefusal(dir: string, checkouts: readonly VerifiedCheckout[], env: Env): string | null {
  const bad = `git is not run with ${dir} as its object folder`;
  if (!path.isAbsolute(dir)) return `${bad}: not an absolute path`;
  let st: fs.Stats;
  try {
    st = fs.lstatSync(dir);
  } catch {
    return `${bad}: it does not exist`;
  }
  if (!st.isDirectory()) return `${bad}: not a folder (a link is refused)`;
  if (typeof process.getuid === "function" && st.uid !== process.getuid()) return `${bad}: another user owns it`;
  if ((st.mode & 0o777) !== 0o700) return `${bad}: its mode is not 0700`;
  const real = realPathOr(dir);
  for (const c of checkouts)
    if (under(real, realPathOr(c.root)) || under(real, realPathOr(c.gitDir)))
      return `${bad}: it is inside the checkout ${c.root}`;
  const held = writableHolder(real, checkouts, env);
  return held ? `${bad}: ${held}` : null;
}

/** `339`: what `pinnedToolCheck` found: the refusal, or the PATH the run keeps (only folders no session can write). */
export type PinnedToolCheck = { refused: string } | { refused?: undefined; path: string };

/**
 * `339`: the programs a sandbox-exempt run finds through `PATH` (`names`, e.g. docker, git, node, claude) must not
 * sit in a folder a sandboxed session can write, or the session would choose what runs outside the sandbox. Each
 * name is looked up as the system would (the first executable regular file along `env.PATH`; an empty or
 * relative entry is the current folder) and refused, naming the program and its path, when its real path (links
 * followed) is inside such a folder (`writableHolder`'s roots, the main checkout's `verifiedCheckouts`). A name
 * not found is not refused: its spawn fails on its own. `execPath` (the running node) is checked too. On success,
 * `path` is `env.PATH` without its relative entries and the entries in a writable folder, so a program planted
 * there after this check is never found. Run before anything is spawned; reads files only.
 */
export function pinnedToolCheck(
  projectDir: string,
  names: readonly string[],
  env: Env,
  cwd: string,
  execPath?: string
): PinnedToolCheck {
  const checkouts = verifiedCheckouts(realPathOr(projectDir));
  if (!checkouts) return { refused: `${projectDir} is not a main checkout` };
  const roots = sessionWritableRoots(checkouts, env);
  if (!roots)
    return {
      refused:
        "the sandbox hides a user settings file, so the programs found through PATH cannot be proven outside every folder a session can write",
    };
  const holder = (p: string) => roots.find((r) => under(realPathOr(p), r)) ?? null;
  const entries = (env.PATH ?? "").split(path.delimiter);
  const held: string[] = [];
  const check = (what: string, file: string) => {
    const h = holder(file);
    if (h)
      held.push(`${what} resolves to ${file} (${realPathOr(file)}), inside ${h}, which a sandboxed session can write`);
  };
  for (const name of names) {
    for (const e of entries) {
      const file = path.resolve(cwd, e || ".", name);
      try {
        fs.accessSync(file, fs.constants.X_OK);
        if (!fs.statSync(file).isFile()) continue;
      } catch {
        continue;
      }
      check(name, file);
      break;
    }
  }
  if (execPath) check("node (the running process)", execPath);
  if (held.length) return { refused: held.join("; ") };
  return { path: entries.filter((e) => e && path.isAbsolute(e) && !holder(e)).join(path.delimiter) };
}

/**
 * Why a link on `p` cannot be vouched for, or null. Every component is read with lstat as written, before any
 * resolution: `p` itself must not be a link, and a link above it must be root's, in a folder only root can
 * write (macOS's `/var` -> `private/var`), so nobody but root chose where it leads.
 */
function untrustedLinkOn(p: string): string | null {
  const abs = path.resolve(p);
  const parts = abs.split(path.sep).filter(Boolean);
  let cur = path.parse(abs).root;
  for (let i = 0; i < parts.length; i++) {
    cur = path.join(cur, parts[i]!);
    let st: fs.Stats;
    try {
      st = fs.lstatSync(cur);
    } catch {
      return `${cur} does not exist`;
    }
    if (!st.isSymbolicLink()) continue;
    if (i === parts.length - 1) return `${cur} is a link`;
    let parent: fs.Stats;
    try {
      parent = fs.statSync(path.dirname(cur));
    } catch {
      return `the folder holding ${cur} cannot be read`;
    }
    if (st.uid !== 0 || parent.uid !== 0 || (parent.mode & 0o022) !== 0)
      return `${cur} is a link that root alone did not place`;
  }
  return null;
}

/**
 * The darwin `getconf` an excluded run asks for the per-user folders: by absolute path (never from PATH), and
 * only when it is a regular file of root's that nobody else can write, in such a folder.
 */
export const GETCONF = "/usr/bin/getconf";

/** Why `file` is not a program only root could have put there, or null. */
export function rootOwnedProgramRefusal(file: string): string | null {
  try {
    const st = fs.lstatSync(file);
    const dir = fs.lstatSync(path.dirname(file));
    if (!st.isFile() || st.uid !== 0 || (st.mode & 0o022) !== 0)
      return `${file} is not a regular file only root can write`;
    if (!dir.isDirectory() || dir.uid !== 0 || (dir.mode & 0o022) !== 0)
      return `${path.dirname(file)} is not a folder only root can write`;
  } catch {
    return `${file} cannot be read`;
  }
  return null;
}

/**
 * macOS's per-user folders a scratch folder may go in: DARWIN_USER_TEMP_DIR (`.../T/`), then
 * DARWIN_USER_CACHE_DIR (`.../C/`), asked of `GETCONF` through `run` (this module starts no process). The cache
 * folder is the one a plain host session can use: there TMPDIR usually is `.../T/` itself, which stays a
 * session-writable root (a session may have set the TMPDIR the excluded command inherits). Empty off macOS or
 * when `GETCONF` is not root's.
 */
export function darwinScratchParents(run: (file: string, args: string[]) => string | null): string[] {
  if (process.platform !== "darwin" || rootOwnedProgramRefusal(GETCONF)) return [];
  return ["DARWIN_USER_TEMP_DIR", "DARWIN_USER_CACHE_DIR"]
    .map((k) => run(GETCONF, [k])?.trim() ?? "")
    .filter((d) => path.isAbsolute(d));
}

/**
 * Makes the scratch object folder of a `212` merge preview in a pinned run, in a parent no sandboxed session
 * can write: macOS's per-user folders (`darwin`, from `darwinScratchParents`), else XDG_RUNTIME_DIR or
 * `/run/user/<uid>`. Each parent is checked as written, before any link is followed (`untrustedLinkOn`): a real
 * folder of this user that only it can write, outside every session-writable folder. The new folder is checked
 * again (`scratchObjectsRefusal`) and removed when it fails. `refused` when no parent qualifies: the caller runs
 * no preview, and never one in the repository. `339`: the pinned image build makes its build context the same way
 * (`prefix` `maestro-worker-image-`), so no sandboxed session can change the Dockerfile docker reads.
 */
export function makeScratchObjects(
  checkouts: readonly VerifiedCheckout[],
  env: Env,
  darwin: string | null | readonly string[],
  prefix = "maestro-plan-"
): { dir: string; refused?: undefined } | { dir?: undefined; refused: string } {
  const uid = typeof process.getuid === "function" ? process.getuid() : null;
  const candidates = [
    ...(Array.isArray(darwin) ? darwin : [darwin]),
    env.XDG_RUNTIME_DIR,
    uid === null ? null : `/run/user/${uid}`,
  ].filter((c): c is string => typeof c === "string" && path.isAbsolute(c));
  const why: string[] = [];
  for (const c of candidates) {
    const link = untrustedLinkOn(c);
    if (link) {
      if (!/does not exist$/.test(link)) why.push(`${c} is not a folder only this user can write (${link})`);
      continue;
    }
    const real = realPathOr(c);
    let st: fs.Stats;
    try {
      st = fs.lstatSync(real);
    } catch {
      continue;
    }
    if (!st.isDirectory() || (uid !== null && st.uid !== uid) || (st.mode & 0o022) !== 0) {
      why.push(`${c} is not a folder only this user can write`);
      continue;
    }
    const held = writableHolder(real, checkouts, env);
    if (held) {
      why.push(`${c}: ${held}`);
      continue;
    }
    let dir: string;
    try {
      dir = fs.mkdtempSync(path.join(real, prefix));
    } catch (err) {
      why.push(`${c}: ${(err as Error).message}`);
      continue;
    }
    const refused = scratchObjectsRefusal(dir, checkouts, env);
    if (!refused) return { dir };
    fs.rmSync(dir, { recursive: true, force: true });
    why.push(refused);
  }
  return {
    refused: `no folder outside the sandbox's writable folders was found for its scratch objects${why.length ? ` (${why.join("; ")})` : ""}`,
  };
}

/**
 * The hardened git environment for runs in `checkout`: fixed settings plus every driver its config defines,
 * as git lists it for that checkout (includes, and the admin folder's config.worktree when
 * extensions.worktreeConfig is on). Null when git cannot list it: no driver can be ruled out.
 */
export function hardenedGitEnvFor(checkout: VerifiedCheckout, env: Env, git: GitRun): Env | null {
  const r = hardenedGitConfig(checkout, env, git);
  return r?.env ?? null;
}

/**
 * `hardenedGitEnvFor` with its reasons: null when git cannot list the config, `refused` when the config sets
 * a key no command-scope value can turn off (`programOverrides`).
 */
function hardenedGitConfig(
  checkout: VerifiedCheckout,
  env: Env,
  git: GitRun
): { env: Env; refused?: undefined } | { env?: undefined; refused: string } | null {
  const base = safeGitEnv(env, GIT_FIXED);
  const located = { ...base, GIT_DIR: checkout.gitDir, GIT_WORK_TREE: checkout.root };
  const names = git(["config", "--name-only", "--list"], checkout.root, located);
  if (names === null) return null;
  const { pairs, refused } = programOverrides(names.split("\n"));
  if (refused)
    return {
      refused: `git is not run in ${checkout.root}: its config sets ${refused}, which runs a program and which git reads first-wins, so it cannot be turned off`,
    };
  return { env: safeGitEnv(env, [...GIT_FIXED, ...pairs]) };
}

export type HardenedRun =
  | { pinned: false }
  | { pinned: true; refused: string }
  | {
      pinned: true;
      refused?: undefined;
      argv: string[];
      main: string;
      checkout: string;
      env: Env;
      /** The checkouts git may act in, read afresh (`verifiedCheckouts(main)`). */
      checkouts: () => VerifiedCheckout[];
    };

/**
 * What an excluded script does first. `argv` is `process.argv.slice(2)`. Not pinned (no leading `--project`):
 * nothing changes, the run is a sandboxed or user-typed one. Pinned (`--project <main> <command> ...`, the form
 * every exclusion uses):
 *   - a second `--project`, a relative or missing main, or a main with no git folder of its own (a `.git` that
 *     is not a real folder, at main or above it) refuses;
 *   - the checkout it acts on is main, or the registered worktree of main (by its admin folder's back-pointer)
 *     that holds the session's folder (CLAUDE_PROJECT_DIR, else cwd); any other folder means main;
 *   - the returned env drops GIT_* and turns hooks, fsmonitor, every configured filter, merge and diff driver
 *     and the other git programs off. The caller assigns it to `process.env` and `chdir`s to `checkout`;
 *     `applyExcludedRun` also pins every git call's git folder (`pinnedGitEnv`).
 */
export function hardenExcludedRun(argv: readonly string[], env: Env, cwd: string, git: GitRun): HardenedRun {
  if (argv[0] !== "--project") return { pinned: false };
  const raw = argv[1];
  const rest = argv.slice(2);
  if (typeof raw !== "string" || !path.isAbsolute(raw))
    return { pinned: true, refused: "--project needs an absolute folder" };
  if (rest.includes("--project")) return { pinned: true, refused: "--project may be given once, first" };
  const main = realPathOr(raw);
  const found = verifiedCheckouts(main);
  if (!found)
    return {
      pinned: true,
      refused: `${main} has no git folder of its own (a .git that is a real folder, at it or above it), so it is not a main checkout`,
    };
  const checkouts = () => verifiedCheckouts(main) ?? [];
  const mainCheckout = found[0]!;
  // `344`: an empty `cwd` (the caller's folder was deleted) falls back to main, never to a lookup of the cwd.
  const held = checkoutHolding(found, env.CLAUDE_PROJECT_DIR || cwd || main);
  const inWorktree = held && held !== mainCheckout ? held : null;
  const checkout = inWorktree ? inWorktree.root : main;
  const listed = hardenedGitConfig(inWorktree ?? mainCheckout, env, git);
  if (!listed)
    return {
      pinned: true,
      refused: `git could not list the config of ${checkout}, so its drivers cannot be turned off`,
    };
  if (listed.refused !== undefined) return { pinned: true, refused: listed.refused };
  const outEnv = listed.env;
  outEnv.CLAUDE_PROJECT_DIR = checkout;
  return { pinned: true, argv: rest, main, checkout, env: outEnv, checkouts };
}

/** The parts of `process` a pinned run changes. */
export interface RunProcess {
  argv: string[];
  env: Env;
  cwd(): string;
  chdir(dir: string): void;
}

type AnyFn = (...a: unknown[]) => unknown;

/** The `child_process` module, as far as a pinned run uses it. This module starts no process itself. */
export type ChildProcessModule = Record<
  "execFileSync" | "spawnSync" | "execFile" | "spawn" | "execSync" | "exec",
  AnyFn
>;

/** The environment variable that marks the process whose git calls `pinGitSpawns` pins (see there). */
export const PINNED_GIT_VAR = "MAESTRO_PINNED_GIT";

function isGitFile(file: unknown): boolean {
  return typeof file === "string" && /^git(?:\.exe|\.cmd)?$/i.test(path.basename(file));
}

/**
 * Wraps `cp`'s spawn functions so that every git a pinned run starts (by file name, through `env` or a shell,
 * or in a shell string: `planGitSpawn`, `shellGitPlan`) gets the git folder of the verified checkout it acts
 * from (`pinnedGitEnv`), never one git finds by searching up from a folder; a form that could replace that
 * folder throws instead of running. Every caller that reaches `child_process` through the module object,
 * the bundled libs included, goes through it.
 *
 * The wrappers act only while `PINNED_GIT_VAR` in `live` (the process environment) holds this call's token,
 * which a real script process keeps to its end. A host that runs several scripts in one process (the test
 * suite's in-process runner) and restores the environment after each sees the wrappers pass every call
 * through from then on, so one run's pinning never reaches the next.
 */
/** A spawn a pinned run refuses; its message starts `Maestro (pinned run): `. */
export class PinnedRefusal extends Error {
  constructor(why: string) {
    super(`Maestro (pinned run): ${why}`);
    this.name = "PinnedRefusal";
  }
}

/** A string `encoding` option other than "buffer": the call returns strings. */
function wantsText(opts: unknown): boolean {
  const enc = opts && typeof opts === "object" ? (opts as { encoding?: unknown }).encoding : undefined;
  return typeof enc === "string" && enc !== "buffer";
}

/**
 * The failed result a refused `spawnSync` returns instead of throwing (its contract is never to throw; callers
 * read `error` and `status`): `error` set, `status` 1, the reason in `stderr`.
 */
function refusedSpawnSync(err: PinnedRefusal, opts: unknown) {
  const text = wantsText(opts);
  const out = text ? "" : Buffer.alloc(0);
  const msg = `${err.message}\n`;
  const errOut = text ? msg : Buffer.from(msg);
  return { pid: 0, output: [null, out, errOut], stdout: out, stderr: errOut, status: 1, signal: null, error: err };
}

export function pinGitSpawns(
  cp: ChildProcessModule,
  run: { checkouts: () => VerifiedCheckout[]; env: Env },
  cwd: () => string,
  live: Env = process.env
): void {
  const token = `${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  live[PINNED_GIT_VAR] = token;
  const active = () => live[PINNED_GIT_VAR] === token;
  // The unwrapped runner lists each target checkout's drivers right before the call it pins.
  const list = gitRunner(cp.execFileSync);
  const envFor = (dir: string, env: unknown, scratch: unknown): Env =>
    pinnedGitEnv(
      run.checkouts(),
      dir,
      (env as Env | undefined) ?? process.env,
      run.env,
      list,
      typeof scratch === "string" ? scratch : undefined
    );
  // A refused call takes the call's own failure path: execFileSync and execSync throw (as on any failure),
  // spawnSync returns a failed result, and spawn, execFile and exec start a node child that prints the reason
  // on stderr and exits 1, so a callback gets its error and a child its 'exit' (an 'error' event with no
  // listener would end the process).
  const orig = { ...cp };
  const failedChild = (name: "spawn" | "execFile" | "exec", err: PinnedRefusal, opts: unknown, cb: unknown) => {
    const script = `process.stderr.write(${JSON.stringify(`${err.message}\n`)});process.exit(1)`;
    const o = opts && typeof opts === "object" ? (opts as Record<string, unknown>) : {};
    const env = { ...process.env, ELECTRON_RUN_AS_NODE: "1" };
    if (name === "spawn") return orig.spawn(process.execPath, ["-e", script], { stdio: o.stdio, env });
    const keep = { env, ...(o.encoding !== undefined ? { encoding: o.encoding } : {}) };
    return typeof cb === "function"
      ? orig.execFile(process.execPath, ["-e", script], keep, cb)
      : orig.execFile(process.execPath, ["-e", script], keep);
  };
  const refused = (name: string, err: unknown, opts: unknown, cb: unknown) => {
    if (!(err instanceof PinnedRefusal) || name === "execFileSync" || name === "execSync") throw err;
    if (name === "spawnSync") return refusedSpawnSync(err, opts);
    return failedChild(name as "spawn" | "execFile" | "exec", err, opts, cb);
  };
  const apply = (plan: GitSpawnPlan, opts: SpawnOpts | null) => {
    if (plan.kind === "refuse") throw new PinnedRefusal(plan.why);
    if (plan.kind === "pass") return null;
    let dir = plan.dir;
    if (plan.location) {
      // `--git-dir` + `--work-tree` on the command line win over GIT_DIR: run only when they are exactly a
      // verified checkout's git folder and work tree.
      const { gitDir, workTree } = plan.location;
      const hit = run
        .checkouts()
        .find((c) => realPathOr(c.gitDir) === realPathOr(gitDir) && realPathOr(c.root) === realPathOr(workTree));
      if (!hit)
        throw new PinnedRefusal(
          `git with --git-dir=${gitDir} --work-tree=${workTree} is not run: that pair is not a checkout this run verified`
        );
      dir = hit.root;
    }
    return { ...(opts ?? {}), env: envFor(dir, opts?.env, opts?.[SCRATCH_OBJECTS]) };
  };
  for (const name of ["execFileSync", "spawnSync", "execFile", "spawn"] as const) {
    const original = orig[name];
    cp[name] = (...a: unknown[]) => {
      if (!active() || typeof a[0] !== "string") return original(...a);
      const hasArgs = Array.isArray(a[1]);
      const args = hasArgs ? (a[1] as unknown[]).map(String) : [];
      const at = hasArgs ? 2 : 1;
      const raw = a[at];
      const opts = raw && typeof raw === "object" ? (raw as SpawnOpts) : null;
      const base = opts?.cwd ? path.resolve(cwd(), opts.cwd) : cwd();
      let next;
      try {
        next = apply(planGitSpawn(a[0], args, !!opts?.shell, base), opts);
      } catch (err) {
        return refused(
          name,
          err,
          opts,
          a.find((x) => typeof x === "function")
        );
      }
      if (!next) return original(...a);
      return original(a[0], hasArgs ? a[1] : [], next, ...a.slice(opts ? at + 1 : at));
    };
  }
  for (const name of ["execSync", "exec"] as const) {
    const original = orig[name];
    cp[name] = (...a: unknown[]) => {
      if (!active() || typeof a[0] !== "string") return original(...a);
      const opts = a[1] && typeof a[1] === "object" ? (a[1] as SpawnOpts) : null;
      const base = opts?.cwd ? path.resolve(cwd(), opts.cwd) : cwd();
      let next;
      try {
        next = apply(shellGitPlan(a[0], base), opts);
      } catch (err) {
        return refused(
          name,
          err,
          opts,
          a.find((x) => typeof x === "function")
        );
      }
      if (!next) return original(...a);
      return original(a[0], next, ...a.slice(opts ? 2 : 1));
    };
  }
}

type SpawnOpts = { cwd?: string; env?: Env; shell?: unknown; [SCRATCH_OBJECTS]?: unknown };

/**
 * What a pinned run does with one spawn: `pass` (no git in it), `pin` (run it with the git folder of the
 * verified checkout holding `dir`), or `refuse` (a form that could hand git a folder the run did not verify).
 */
export type GitSpawnPlan =
  | { kind: "pass" }
  /** `location`: the `--git-dir`/`--work-tree` pair the call names, run only when it is a verified checkout. */
  | { kind: "pin"; dir: string; location?: { gitDir: string; workTree: string } }
  | { kind: "refuse"; why: string };

const PASS: GitSpawnPlan = { kind: "pass" };

/** `git` as a command word anywhere in a shell string (`git`, `/usr/bin/git`, `git.exe`), not `.git` or `github`. */
const GIT_WORD = /(?:^|[\s;&|(){}`'"=/\\])git(?:\.exe|\.cmd)?(?=$|[\s;&|(){}`'"])/i;

/** One word of a shell command as git would receive it. */
interface ShWord {
  /** Its literal text with quotes and escapes resolved (an expansion's part left as written). */
  text: string;
  /** Holds a parameter expansion, a glob, a brace expansion or a leading `~`: its final text is unknown. */
  dynamic: boolean;
  /** The text after the last dynamic part (the whole text when static). */
  tail: string;
  /** Written as `NAME=`, `NAME+=` or `NAME[...]=` with the name unquoted: a shell assignment. */
  assign: boolean;
}

/** A shell string cut into simple commands, or the reason it cannot be read with certainty. */
type ShParse = { commands: ShWord[][]; seps: string[] } | { refuse: string };

/** `$'...'` (ANSI-C quoting)'s body decoded: `\xHH`, `\uHHHH`, `\UHHHHHHHH`, octal `\NNN`, `\n` `\t`, other `\c` as `c`. */
function decodeAnsiC(body: string): string {
  return body.replace(
    /\\(x[0-9a-fA-F]{1,2}|u[0-9a-fA-F]{1,4}|U[0-9a-fA-F]{1,8}|[0-7]{1,3}|[\s\S])/g,
    (_e, c: string) => {
      if (/^[xuU]./.test(c)) return String.fromCodePoint(parseInt(c.slice(1), 16));
      if (/^[0-7]+$/.test(c)) return String.fromCharCode(parseInt(c, 8));
      return (
        ({ n: "\n", t: "\t", r: "\r", a: "\x07", b: "\b", e: "\x1b", f: "\f", v: "\v" } as Record<string, string>)[c] ??
        c
      );
    }
  );
}

/**
 * Reads shell string `cmd` as POSIX sh and bash would split it: quotes, `$'...'`, backslashes, operators
 * (`;` `&` `|` `&&` `||` newline `(` `)`), redirections (their targets are not command words; `2>&1`), comments.
 * Refuses what cannot be read with certainty: command substitution (`$(`, a backtick), process substitution,
 * a here-document, an unterminated quote.
 */
function parseShell(cmd: string): ShParse {
  const commands: ShWord[][] = [];
  const seps: string[] = [];
  let words: ShWord[] = [];
  let w: ShWord | null = null;
  let raw = "";
  let redirectNext = false;
  const start = () => (w ??= { text: "", dynamic: false, tail: "", assign: false });
  const lit = (t: string) => {
    start();
    w!.text += t;
    w!.tail += t;
  };
  const dyn = (t: string) => {
    start();
    w!.text += t;
    w!.dynamic = true;
    w!.tail = "";
  };
  const endWord = () => {
    if (w) {
      w.assign = /^[A-Za-z_][A-Za-z0-9_]*(?:\[[^\]]*\])?\+?=/.test(raw);
      if (redirectNext) redirectNext = false;
      else words.push(w);
    }
    w = null;
    raw = "";
  };
  const endCommand = (sep: string) => {
    endWord();
    if (words.length) commands.push(words);
    words = [];
    seps.push(sep);
  };
  for (let i = 0; i < cmd.length; i++) {
    const c = cmd[i]!;
    const next = cmd[i + 1];
    if (c === " " || c === "\t") endWord();
    else if (c === "\n" || c === ";" || c === "&" || c === "|" || c === "(" || c === ")") {
      if ((c === "&" || c === "|" || c === ";") && next === c) {
        endCommand(c + c);
        i++;
      } else endCommand(c);
    } else if (c === "<" || c === ">") {
      if (c === "<" && next === "<") return { refuse: "a here-document" };
      if (next === "(") return { refuse: "process substitution" };
      // A file descriptor number written right before the operator (`2>&1`) is part of the redirection.
      const fd = w as ShWord | null; // assigned through the closures above, which narrowing does not see
      if (fd && !fd.dynamic && /^\d+$/.test(raw) && raw === fd.text) {
        w = null;
        raw = "";
      } else endWord();
      while (cmd[i + 1] === ">" || cmd[i + 1] === "&" || cmd[i + 1] === "|") i++;
      redirectNext = true;
    } else if (c === "#" && !w) {
      const nl = cmd.indexOf("\n", i);
      i = nl < 0 ? cmd.length : nl - 1;
    } else if (c === "'") {
      const j = cmd.indexOf("'", i + 1);
      if (j < 0) return { refuse: "an unterminated quote" };
      raw += cmd.slice(i, j + 1);
      lit(cmd.slice(i + 1, j));
      i = j;
    } else if (c === "$" && next === "'") {
      let j = i + 2;
      while (j < cmd.length && cmd[j] !== "'") j += cmd[j] === "\\" ? 2 : 1;
      if (j >= cmd.length) return { refuse: "an unterminated quote" };
      raw += cmd.slice(i, j + 1);
      lit(decodeAnsiC(cmd.slice(i + 2, j)));
      i = j;
    } else if (c === '"' || (c === "$" && next === '"')) {
      let j = c === "$" ? i + 2 : i + 1;
      let body = "";
      let isDyn = false;
      for (; j < cmd.length && cmd[j] !== '"'; j++) {
        const d = cmd[j]!;
        if (d === "\\" && j + 1 < cmd.length) {
          const e = cmd[j + 1]!;
          if (e === "\n") j++;
          else if ('$`"\\'.includes(e)) {
            body += e;
            j++;
          } else body += d;
        } else if (d === "`" || (d === "$" && cmd[j + 1] === "(")) return { refuse: "command substitution" };
        else if (d === "$" && /[A-Za-z0-9_{@*#?!$-]/.test(cmd[j + 1] ?? "")) {
          isDyn = true;
          body += d;
        } else body += d;
      }
      if (j >= cmd.length) return { refuse: "an unterminated quote" };
      raw += cmd.slice(i, j + 1);
      if (isDyn) dyn(body);
      else lit(body);
      i = j;
    } else if (c === "\\") {
      if (next === "\n") i++;
      else if (next !== undefined) {
        raw += c + next;
        lit(next);
        i++;
      }
    } else if (c === "`" || (c === "$" && next === "(")) return { refuse: "command substitution" };
    else if (c === "$" && next !== undefined && /[A-Za-z0-9_{@*#?!$-]/.test(next)) {
      let j = i + 1;
      if (next === "{") {
        const k = cmd.indexOf("}", j);
        if (k < 0) return { refuse: "an unterminated ${" };
        j = k;
      } else if (/[A-Za-z_]/.test(next)) while (/[A-Za-z0-9_]/.test(cmd[j + 1] ?? "")) j++;
      raw += cmd.slice(i, j + 1);
      dyn(cmd.slice(i, j + 1));
      i = j;
    } else if (
      "*?[".includes(c) ||
      (c === "~" && !w) ||
      ((c === "{" || c === "}") && (w || /[^\s;&|()<>]/.test(next ?? " ")))
    ) {
      raw += c;
      dyn(c);
    } else {
      raw += c;
      lit(c);
    }
  }
  endCommand("");
  if (redirectNext) return { refuse: "a redirection without a target" };
  return { commands, seps };
}

/** Words that open or close a shell construct and run nothing themselves. */
const SH_RESERVED = new Set([
  "if",
  "then",
  "else",
  "elif",
  "fi",
  "do",
  "done",
  "while",
  "until",
  "!",
  "{",
  "}",
  "time",
]);
/**
 * Programs that run a later argument as a command: every shell in the shared set (`407`: shell-names.ts, so a
 * shell another guard knows is never passed here unread), and the programs that start another one
 * (`WRAPPER_NAMES`, git-spawn-wrappers.ts; `flock` since `408`). `busybox` is not in it: the planner reads its
 * applet as the program it runs (`busybox sh -c ...` is `sh -c ...`).
 */
export const GIT_SPAWN_RUNNERS: ReadonlySet<string> = new Set([...WRAPPER_NAMES, ...SHELL_NAMES]);

function shRefusal(why: string): GitSpawnPlan {
  return { kind: "refuse", why: `a shell command with ${why} is not run in a pinned run` };
}

type ShRead = { git: string[][] } | GitSpawnPlan;

/** An argument list as the words of one command: literal, never an assignment (`env`'s own rule reads those). */
function argvWords(file: string, args: readonly string[]): ShWord[] {
  return [file, ...args].map((text) => ({ text, dynamic: false, tail: text, assign: false }));
}

/** `408`: the planner's readers handed to the wrapper scan (`wrappedRuns`), at nesting `depth`. */
function wrapJudges(depth: number): WrapJudges<ShWord, GitSpawnPlan> {
  const wrap = (read: ShRead) => ("kind" in read ? { inner: read } : { git: read.git });
  return {
    text: (text) => wrap(shellGitCommands(text, depth + 1)),
    command: (text, after) => {
      const parse = parseShell(text);
      if ("refuse" in parse) return { inner: shRefusal(parse.refuse) };
      if (parse.commands.length !== 1) return { inner: shRefusal("`env -S` text that is not one command") };
      return wrap(commandGit([...parse.commands[0]!, ...after], depth + 1));
    },
  };
}

/**
 * The git commands one simple command `words` runs (each as its static words after `git`), or a refusal. Fail
 * closed: any assignment, `read`, `printf -v` or other variable-setting builtin refuses; so does a command name
 * built at run time (unless its static tail is a path to a program other than git or a shell), git (directly,
 * through `env`/`xargs`/`find -exec` or any other word of a command) followed by a word with an expansion, git
 * options outside `gitGlobalOptions`' allowlist, `--git-dir`/`--work-tree` (argv only), and a shell reading
 * stdin. A shell's `-c` script is read the same way. `408`: behind a program that runs another program
 * (`isWrapper`) every shell, command text, `env` and `exec` option, `sudo` and setter is read as
 * `wrappedRuns` says, and a word built at run time refuses.
 */
function commandGit(words: ShWord[], depth: number): ShRead {
  if (depth > 4) return shRefusal("shells nested too deep");
  let i = 0;
  while (i < words.length && !words[i]!.dynamic && SH_RESERVED.has(words[i]!.text)) {
    // `408`: `time -p cmd` times `cmd`; its `-p` is the keyword's own option, never the program.
    if (words[i]!.text === "time")
      while (words[i + 1] && !words[i + 1]!.dynamic && /^(?:-p|--)$/.test(words[i + 1]!.text)) i++;
    i++;
  }
  if (i >= words.length) return { git: [] };
  const head = words[i]!;
  if (!head.dynamic && /^(?:for|select|case|in|esac)$/.test(head.text)) return { git: [] };
  if (words.some((x) => x.assign)) return shRefusal("a variable assignment");
  let name: string;
  if (head.dynamic) {
    if (!head.tail.includes("/") || !path.basename(head.tail)) return shRefusal("a command name built at run time");
    name = path.basename(head.tail);
  } else name = path.basename(head.text);
  // `407`: `busybox <applet> ...` runs the applet; it is read as that program (`busybox sh -c` as `sh -c`).
  while (name === BUSYBOX && i + 1 < words.length && !words[i + 1]!.text.startsWith("-")) {
    i++;
    if (words[i]!.dynamic) return shRefusal("a `busybox` applet built at run time");
    name = path.basename(words[i]!.text);
  }
  if (SH_SETTERS.has(name)) return shRefusal(`\`${name}\``);
  if (name === "printf" && words.some((x) => !x.dynamic && /^-[a-zA-Z]*v/.test(x.text)))
    return shRefusal("`printf -v`");
  const rest = words.slice(i + 1);
  if (/^git(?:\.exe|\.cmd)?$/i.test(name)) {
    if (rest.some((x) => x.dynamic)) return shRefusal("an expansion in git's words");
    const args = rest.map((x) => x.text);
    const opts = gitGlobalOptions(args, "/");
    if (opts.refused !== null) return gitOptionRefusal(opts.refused);
    if (opts.location) return gitOptionRefusal("--git-dir");
    const refusedCommand = gitCommandRefusal(opts.command);
    if (refusedCommand) return refusedCommand;
    return { git: [args] };
  }
  if (isShellProgram(name)) {
    const c = rest.findIndex((x) => !x.dynamic && /^-[a-zA-Z]*c[a-zA-Z]*$/.test(x.text));
    if (c < 0) {
      // A script file runs as the argv form does (pinned); a shell reading stdin runs text this string feeds it.
      if (!rest.some((x) => !x.text.startsWith("-"))) return shRefusal(`\`${name}\` reading its script from stdin`);
      if (rest.some((x) => x.dynamic)) return shRefusal(`\`${name}\` with an expansion in its words`);
      return { git: [] };
    }
    const at = rest[c + 1]?.text === "--" ? c + 2 : c + 1;
    const script = rest[at];
    if (!script || script.dynamic) return shRefusal(`\`${name} -c\` with a script built at run time`);
    return shellGitCommands(script.text, depth + 1);
  }
  const git: string[][] = [];
  const g = rest.findIndex((x) => !x.dynamic && /^git(?:\.exe|\.cmd)?$/i.test(path.basename(x.text)));
  if (g >= 0) {
    const after = rest.slice(g + 1);
    if (after.some((x) => x.dynamic)) return shRefusal("an expansion in git's words");
    const args = after.map((x) => x.text);
    const opts = gitGlobalOptions(args, "/");
    if (opts.refused !== null) return gitOptionRefusal(opts.refused);
    if (opts.location) return gitOptionRefusal("--git-dir");
    const refusedCommand = gitCommandRefusal(opts.command);
    if (refusedCommand) return refusedCommand;
    if (name === "env" && rest.slice(0, g).some((x) => x.text.startsWith("-")))
      return shRefusal("an `env` option before git");
    git.push(args);
  }
  if (isWrapper(name)) {
    if (rest.some((x) => x.dynamic)) return shRefusal(`\`${name}\` running a command built at run time`);
    const program: ShWord = { text: name, dynamic: false, tail: name, assign: false };
    const wrapped = wrappedRuns([program, ...rest], wrapJudges(depth));
    if ("inner" in wrapped) return wrapped.inner;
    if ("why" in wrapped) return shRefusal(wrapped.why);
    git.unshift(...wrapped.git);
  }
  return { git };
}

/** The git commands in shell string `cmd` (`commandGit` on each simple command), or a refusal. */
function shellGitCommands(
  cmd: string,
  depth = 0
): { git: string[][]; parse: { commands: ShWord[][]; seps: string[] } } | GitSpawnPlan {
  if (depth > 4) return shRefusal("shells nested too deep");
  const parse = parseShell(cmd);
  if ("refuse" in parse) return shRefusal(parse.refuse);
  const git: string[][] = [];
  for (const words of parse.commands) {
    const read = commandGit(words, depth);
    if ("kind" in read) return read;
    git.push(...read.git);
  }
  return { git, parse };
}

/**
 * The plan for a shell string run from `base` in a pinned run. Never `pass`. Refused unless every word git
 * could see is literal and allowed (`shellGitCommands`). A string that is exactly `git ...` or
 * `cd <literal dir> && git ...` is pinned to the checkout its `cd` and `-C` name, as the argv form is; every
 * other string runs with the git folder of the checkout holding `base` (outside every checkout: none).
 */
export function shellGitPlan(cmd: string, base: string): GitSpawnPlan {
  const read = shellGitCommands(cmd);
  if ("kind" in read) return read;
  const { commands, seps } = read.parse;
  // `git ...` or `env git ...` (an `env` option or assignment was already refused).
  const gitWord = (x: ShWord | undefined) => !!x && !x.dynamic && /^git(?:\.exe|\.cmd)?$/i.test(path.basename(x.text));
  const isGit = (ws: ShWord[]) => gitWord(ws[0]) || (ws[0]!.text === "env" && !ws[0]!.dynamic && gitWord(ws[1]));
  if (commands.length === 1 && isGit(commands[0]!)) return { kind: "pin", dir: gitActsFrom(read.git[0]!, base) };
  const [cd, second] = commands;
  if (
    commands.length === 2 &&
    seps[0] === "&&" &&
    cd!.length === 2 &&
    cd![0]!.text === "cd" &&
    !cd![0]!.dynamic &&
    !cd![1]!.dynamic &&
    isGit(second!)
  )
    return { kind: "pin", dir: gitActsFrom(read.git[0]!, path.resolve(base, cd![1]!.text)) };
  return { kind: "pin", dir: base };
}

/**
 * The plan for an argv spawn (`execFileSync`, `spawnSync`, `execFile`, `spawn`) of `file` with `args` from
 * `base`. `git` itself: its options before the subcommand against the allowlist (`gitGlobalOptions`), then
 * pinned by its `-C` (or to the verified checkout its `--git-dir`/`--work-tree` pair names). With `shell`, the
 * joined command is a shell string (`shellGitPlan`). A shell: its `-c` script's plan (a `--` after `-c`
 * skipped), else (a script file) pinned to `base`, (stdin) refused. `env`: refused with an option or a `GIT_*`
 * or `PATH` assignment, else git's plan. Any other program that runs its arguments (`xargs`, `nice`, `sudo`,
 * `find`, `flock`, ...): refused when git is among them, then (`408`) refused when the string form's reading of
 * the same words refuses (`commandGit`, `wrappedRuns`), else pinned to `base`'s checkout. `busybox <applet>`: the
 * applet's plan (`407`). Every other program passes (a program that starts git itself keeps the run-wide
 * hardening).
 */
export function planGitSpawn(file: string, args: readonly string[], shell: boolean, base: string): GitSpawnPlan {
  if (shell) return shellGitPlan([file, ...args].join(" "), base);
  if (isGitFile(file)) return gitArgsPlan(args, base);
  const name = path.basename(file);
  if (name === BUSYBOX)
    return args[0] && !args[0].startsWith("-") ? planGitSpawn(args[0], args.slice(1), false, base) : PASS;
  if (!GIT_SPAWN_RUNNERS.has(name)) return PASS;
  if (isShellProgram(name)) {
    const c = args.findIndex((x) => /^-[a-zA-Z]*c[a-zA-Z]*$/.test(x));
    const at = c >= 0 && args[c + 1] === "--" ? c + 2 : c + 1;
    if (c >= 0) return typeof args[at] === "string" ? shellGitPlan(args[at]!, base) : shRefusal("an empty `-c`");
    if (!args.some((x) => !x.startsWith("-"))) return shRefusal(`\`${name}\` reading its script from stdin`);
    return { kind: "pin", dir: base };
  }
  if (name === "env") {
    let i = 0;
    for (; i < args.length; i++) {
      const a = args[i]!;
      if (a.startsWith("-"))
        return { kind: "refuse", why: `\`env ${a}\` before a command may drop the git folder this run sets` };
      if (!/^[A-Za-z_][A-Za-z0-9_]*=/.test(a)) break;
      if (/^(?:GIT_|PATH=)/i.test(a))
        return { kind: "refuse", why: `\`${a.split("=")[0]}=\` before a command would change which git runs or where` };
    }
    if (i < args.length && isGitFile(args[i])) return gitArgsPlan(args.slice(i + 1), base);
  }
  if (args.some((x) => isGitFile(x) || GIT_WORD.test(x) || /GIT_[A-Za-z0-9_]*=/.test(x)))
    return {
      kind: "refuse",
      why: `\`${name}\` running git is not run: it could reach a git folder this run did not verify`,
    };
  // `408`: what the program runs is read as the string form reads it (a shell's `-c` script, a command text,
  // an `env` or `exec` option, `sudo`, a setter); this only adds refusals to the ones above.
  const read = commandGit(argvWords(file, args), 0);
  if ("kind" in read) return read;
  return { kind: "pin", dir: base };
}

/** A `GitRun` over `execFile` (an `execFileSync`): stdout trimmed, null when git fails. */
function gitRunner(execFile: AnyFn): GitRun {
  return (args, cwd, env) => {
    try {
      return String(execFile("git", args, { cwd, env, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] })).trim();
    } catch {
      return null;
    }
  };
}

/**
 * `hardenExcludedRun` applied to the running process: `argv` loses the `--project <main>` pair, `env` is
 * replaced in place by the hardened one, the process moves into the checkout it acts on, and every later git
 * call gets its git folder from the verified checkouts (`pinGitSpawns`). Returns the verdict; a refusal
 * changes nothing and the caller exits. `cp` is `require("child_process")`, wrapped in place.
 */
export function applyExcludedRun(proc: RunProcess, cp: ChildProcessModule): HardenedRun {
  // `344`: a `!` shell whose folder was deleted has no cwd; the absolute `--project` decides the run, so a missing
  // cwd is never an ENOENT (uv_cwd) crash.
  let cwd = "";
  try {
    cwd = proc.cwd();
  } catch {
    cwd = "";
  }
  const run = hardenExcludedRun(proc.argv.slice(2), proc.env, cwd, gitRunner(cp.execFileSync));
  if (!run.pinned || run.refused !== undefined) return run;
  proc.argv.splice(2, proc.argv.length - 2, ...run.argv);
  for (const k of Object.keys(proc.env)) delete proc.env[k];
  Object.assign(proc.env, run.env);
  proc.chdir(run.checkout);
  pinGitSpawns(cp, run, () => proc.cwd(), proc.env);
  return run;
}

/**
 * The installer's form of the pinning: its exclusion passes the main checkout as the first argument, not
 * `--project`. When `projectDir` has a git folder of its own (a real `.git` folder, at it or above it), every
 * later git the process starts gets the git folder of the verified checkout it acts from, with the fixed
 * hardening; returns true. Otherwise (no repository, or a worktree whose `.git` is a file) nothing changes
 * and git keeps its own search; returns false.
 */
export function pinInstallerGit(cp: ChildProcessModule, projectDir: string, env: Env = process.env): boolean {
  if (!path.isAbsolute(projectDir) || !verifiedCheckouts(projectDir)) return false;
  const main = realPathOr(projectDir);
  pinGitSpawns(
    cp,
    { checkouts: () => verifiedCheckouts(main) ?? [], env: safeGitEnv(env, GIT_FIXED) },
    () => process.cwd(),
    env
  );
  return true;
}

/**
 * The first symlink (or non-folder) between `root` and `file`'s folder, or at `file` itself, or null. An
 * excluded script that writes a project file by path checks it first, so a link planted in a writable folder
 * does not carry the unsandboxed write elsewhere. A check by path: a swap after it is the accepted `310` race.
 */
export function linkOnPath(root: string, file: string): string | null {
  const rel = path.relative(root, file);
  if (rel.startsWith("..") || path.isAbsolute(rel)) return file;
  let at = root;
  for (const part of rel.split(path.sep)) {
    at = path.join(at, part);
    let st: fs.Stats;
    try {
      st = fs.lstatSync(at);
    } catch {
      return null; // not there yet: nothing to follow
    }
    if (st.isSymbolicLink()) return at;
  }
  return null;
}

/** Writable-folder check for an entry the user wrote: the file a `node <file>` entry runs, when a session can write it. */
export function userEntryRunsWritableFile(value: string, projectDir: string, env: Env = process.env): string | null {
  const m = /^(?:node|bash|sh|python3?)\s+(\S+)/.exec(value.trim());
  if (!m) return null;
  const file = m[1]!.replace(/^['"]|['"]$/g, "");
  const main = realPathOr(projectDir);
  const abs = path.resolve(main, expandHome(file, env.HOME || os.homedir()));
  if (!path.isAbsolute(file) && !file.startsWith("~")) return abs; // relative: matches a planted file under any cwd
  const user = readUserSettingsStates(main, env).map((f) => f.json);
  const list = [
    ...user,
    readJsonOr(path.join(main, ".claude", "settings.json")),
    readJsonOr(path.join(main, ".claude", "settings.local.json")),
  ];
  const roots = [...workerWritableRoots(main, list, env), path.dirname(main)];
  return roots.some((r) => under(realPathOr(abs), r)) ? abs : null;
}
