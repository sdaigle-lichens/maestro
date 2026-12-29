// Removing Maestro's runtime half from a project, from the app.
//
// PORTED FROM plugins/maestro/scripts/maestro-uninstall.js. The mirror of install.ts,
// and deliberately not symmetrical with it: install writes files the app owns, uninstall deletes
// files the USER may have hours of work in. That asymmetry is the whole design here.
//
//   THE TWO LEVELS ARE THE CONTRACT. The default removes the registered hooks and the ephemeral
//   session files and KEEPS `.claude/maestro.json` — someone who wants the hooks to stop firing
//   has not asked to throw away their workflow graph and rule assignments. Only an explicit purge
//   also removes the orchestrator skill, the copied scripts, and the config. Collapsing the two
//   into one action, or making purge the default, turns "stop the hooks" into silent data loss.
//
// Three rules this file exists to enforce:
//
//   1. REMOVE ONLY OUR OWN. `.claude/settings.json` is a file users hand-edit. A command is ours
//      only if it points into `.claude/scripts/` AND names a script we register — other hooks,
//      other matchers, other events, and every non-hook key survive untouched. A settings file
//      emptied or clobbered on uninstall is a worse bug than anything install can cause.
//   2. NOTHING, OR EVERYTHING ASKED FOR. Like install, the settings preflight runs before the
//      first deletion, so a project whose settings.json doesn't parse is left exactly as it was
//      instead of half-uninstalled.
//   3. PURGE DELETES WHAT INSTALL CREATED — no more, no less. Targets come from the runtime
//      manifest plus a sweep of the two directories the app owns (`.claude/scripts/` and
//      `.claude/templates/handoffs/`), so a project installed by an OLDER release is not left with
//      orphans of scripts that release shipped. `.claude/templates/handoffs/` is exactly that case
//      as of `033`: NOTHING installs there any more, and the sweep stays precisely so a project
//      installed before `0.4.2` does not keep 23 orphaned files forever.
//
//      `.claude/handoffs/` is a different thing and is STILL never touched, by either level. It is
//      now where install materializes a project's tracked copies (`handoff-sync.ts`) — but a
//      hand-edit there is the user's own content, the slice records nothing a purge could use to
//      tell an edited copy from a fresh one, and the same argument that keeps `maestro.json` out of
//      a plain uninstall keeps every file here out of both.
//
//      `.claude/reports/` is the same kind of thing, for the same reason, and is likewise never
//      touched by either level. It is where install materializes a project's tracked report
//      overrides (`report-sync.ts`); the `reports` slice that would let a purge tell a fresh copy
//      from a hand-edited one lives in the config a purge is about to delete, so the directory is
//      simply never in this file's target list. See the `materializedReports`/`materializedHandoffs`
//      findings below, which report both directories so a purge says what it left (`059`).

import fs from "node:fs";
import path from "node:path";
import { maestroJsonPath } from "./config.js";
import { orchestratorSkillPath } from "./render.js";
import { tasksDirFor, CLAIMS_DIR_NAME, TASKS_SUBDIR } from "./tasks.js";
import { SESSIONS_DIR_NAME } from "./session-paths.js";
import { removeHooksWhere, scriptNameIn } from "./hook-arbitration.js";
import { removeSecretScan, secretScanFiles } from "./secret-scan-hook.js";
import {
  HOOK_REGISTRATIONS,
  RETIRED_HOOK_SCRIPTS,
  installStatus,
  localSettingsPathFor,
  projectPath,
  readSettings,
  removeChannelAllowRule,
  removeApprovalDenyRules,
  removeSandboxReadWrite,
  removeSandboxAllowRead,
  launchesAllowReadEntries,
  workerSandboxEntries,
  requirePluginRoot,
  runtimeAssets,
  settingsPathFor,
  writeJsonAtomic,
  type Settings,
} from "./install.js";
import type { MaestroTasksFinding, MaterializedFilesFinding, UninstallPlan, UninstallReport } from "./contracts.js";

export type { UninstallPlan, UninstallReport };

export interface UninstallOptions {
  /**
   * Also delete the orchestrator skill, the copied runtime scripts, any handoff protocols an
   * older release installed under `.claude/templates/handoffs/`, and `maestro.json`. Destructive
   * and irreversible — never default it to true. `.claude/handoffs/` survives a purge; see this
   * file's header.
   */
  purge?: boolean;
  /**
   * Also delete `.claude/maestro-tasks/` — the file-based task queue `/to-maestro-tasks` writes.
   * A second, independent opt-in on top of `purge` (an error without it): that queue is
   * user-authored content, not an install artifact, and a purge alone must never take it.
   */
  deleteMaestroTasks?: boolean;
  /** Where the app's runtime files live. Defaults to the same lookup install uses. */
  pluginRoot?: string;
}

/**
 * What's in the file-based task queue right now, independent of which uninstall level runs — the
 * read that fills the plan's `maestroTasks`, so the UI can show the user what a follow-up
 * `deleteMaestroTasks` purge would take before they opt into it.
 */
function findMaestroTasks(projectRoot: string): MaestroTasksFinding {
  const dir = tasksDirFor(projectRoot);
  let files: string[] = [];
  try {
    files = fs
      .readdirSync(dir)
      .filter((f) => f.endsWith(".md"))
      .sort((a, b) => a.localeCompare(b));
  } catch {
    files = [];
  }
  return { dir: TASKS_SUBDIR, files, hasStatusJson: fs.existsSync(path.join(dir, "status.json")) };
}

/**
 * What's materialized under `.claude/reports/` or `.claude/handoffs/` right now, independent of
 * which uninstall level runs — neither is ever a purge target (see this file's header), so this is
 * purely informational: it fills `materializedReports`/`materializedHandoffs` so a purge can say
 * what it left rather than going quiet about the two directories it never touches (`059`).
 */
function findMaterializedFiles(projectRoot: string, relDir: string): MaterializedFilesFinding {
  const abs = projectPath(projectRoot, relDir);
  if (!fs.existsSync(abs)) return { dir: relDir, files: [] };
  // `filesUnder` returns paths PROJECT-relative (`.claude/reports/backend.md`); this finding's
  // `files` are relative to `dir` itself instead, matching `MaestroTasksFinding`'s bare filenames.
  const prefix = `${relDir}/`;
  const files = filesUnder(projectRoot, relDir)
    .filter((f) => f.endsWith(".md"))
    .map((f) => f.slice(prefix.length));
  return { dir: relDir, files };
}

/**
 * The per-session state the runtime writes into `.claude/`.
 *
 * `maestro_sessions/` (`064`) is the live one — a directory per Claude Code session holding that
 * session's `log.jsonl`, `session.json` and `tasks.json`. The three flat names after it are the
 * pre-`064` layout, still removed because a project that ran an older runtime has them sitting
 * there with nothing else to clear them. All of it is recreated by the next session and gitignored
 * by the install, so deleting it loses nothing; `tasks.json` is a ledger of step labels, NOT the
 * user's tasks (those live in Claude Code's task system and in `.claude/maestro-tasks/`).
 *
 * Removed at EVERY level, purge or not — unlike `maestro-session-cleanup`, which scopes its
 * deletion to the one ending session, an uninstall is the whole project's runtime going away.
 */
const SESSION_FILES = [
  SESSIONS_DIR_NAME,
  "maestro_session.json",
  "maestro_session.log.jsonl",
  "maestro_session_tasks.json",
];

// ── which hook commands are ours ───────────────────────────────────────────

const HOOK_SCRIPT_NAMES = new Set([...HOOK_REGISTRATIONS.map((r) => r.script), ...RETIRED_HOOK_SCRIPTS]);

/** Does this command run one of the scripts we register (or retired)? See `scriptNameIn`. */
function maestroScriptIn(command: unknown): string | null {
  return scriptNameIn(command, HOOK_SCRIPT_NAMES);
}

/** Hook ids in `settings` that belong to Maestro, in the order they appear. */
function maestroHookIds(settings: Settings): string[] {
  const ids: string[] = [];
  const hooks = settings.hooks;
  if (!hooks || typeof hooks !== "object") return ids;
  for (const [event, entries] of Object.entries(hooks)) {
    if (!Array.isArray(entries)) continue;
    for (const entry of entries) {
      if (!entry || !Array.isArray(entry.hooks)) continue;
      for (const h of entry.hooks) {
        const script = h && maestroScriptIn(h.command);
        if (script) ids.push(`${event}:${script}`);
      }
    }
  }
  return ids;
}

/** Strip every Maestro hook from `settings` in place. Returns the ids removed. */
function removeMaestroHooks(settings: Settings): string[] {
  return removeHooksWhere(settings, maestroScriptIn);
}

// ── what a purge would delete ──────────────────────────────────────────────

/** Files under `dir`, project-relative with `/` separators, recursively, sorted. */
function filesUnder(projectRoot: string, dir: string): string[] {
  const abs = projectPath(projectRoot, dir);
  if (!fs.existsSync(abs)) return [];
  const out: string[] = [];
  for (const entry of fs.readdirSync(abs, { withFileTypes: true })) {
    const rel = `${dir}/${entry.name}`;
    if (entry.isDirectory()) out.push(...filesUnder(projectRoot, rel));
    else out.push(rel);
  }
  return out.sort();
}

/**
 * Is this file in `.claude/scripts/` one the app put there?
 *
 * The manifest covers what the CURRENT release installs; this predicate covers what an older one
 * did. `maestro-` is the app's namespace inside its own scripts directory and `bash-validation.sh`
 * is the one exception it shipped under another name — anything else in there is the user's.
 */
function looksAppInstalled(rel: string): boolean {
  const name = path.posix.basename(rel);
  return name.startsWith("maestro-") || RETIRED_HOOK_SCRIPTS.includes(name);
}

/**
 * Everything a purge would delete, project-relative, existing-only.
 *
 * MOST CONSEQUENTIAL FIRST. The list runs to a dozen-odd scripts, and the confirmation renders it
 * in order — with `maestro.json` last it would sit below the fold of the scroll box, which is the
 * one file the user cannot get back. De-duplicated because the manifest and the sweep overlap on
 * every current install.
 */
export function purgeTargets(projectRoot: string, pluginRoot?: string): string[] {
  const rel = (abs: string) => path.relative(projectRoot, abs).split(path.sep).join("/");
  const candidates = [
    rel(maestroJsonPath(projectRoot)),
    rel(orchestratorSkillPath(projectRoot)),
    // Left by the installer when it migrates a skill that predates the managed regions. Purge is
    // the only thing that removes it; a default uninstall keeps the user's prose.
    `${rel(orchestratorSkillPath(projectRoot))}.bak`,
    ...runtimeAssets(pluginRoot).map((a) => a.dest),
    // Scripts and handoff protocols an older release installed and this one no longer ships.
    ...filesUnder(projectRoot, ".claude/scripts").filter(looksAppInstalled),
    ...filesUnder(projectRoot, ".claude/templates/handoffs"),
  ];

  const seen = new Set<string>();
  return candidates.filter((c) => {
    if (seen.has(c) || !fs.existsSync(projectPath(projectRoot, c))) return false;
    seen.add(c);
    return true;
  });
}

/**
 * Remove directories left empty by `removed`, deepest first, stopping at `.claude`.
 *
 * `.claude/scripts` has to go for `InstallStatus.installed` to read false after a purge. Pruning
 * only EMPTY directories is what makes that safe: a user's own script in there keeps the directory
 * alive, and `.claude` itself is never removed — it is the user's, not ours.
 */
function pruneEmptyDirs(projectRoot: string, removed: string[]): string[] {
  const stop = projectPath(projectRoot, ".claude");
  const dirs = new Set<string>();
  for (const relPath of removed) {
    let dir = path.dirname(projectPath(projectRoot, relPath));
    while (dir !== stop && dir.startsWith(stop + path.sep)) {
      dirs.add(dir);
      dir = path.dirname(dir);
    }
  }
  const pruned: string[] = [];
  // Longest path first: a child is always a strictly longer string than its parent, so this
  // visits leaves before the directories that contain them.
  for (const dir of [...dirs].sort((a, b) => b.length - a.length)) {
    try {
      fs.rmdirSync(dir); // throws ENOTEMPTY when anything is left, which is exactly the guard
      pruned.push(path.relative(projectRoot, dir).split(path.sep).join("/"));
    } catch {
      /* not empty, or already gone */
    }
  }
  return pruned;
}

// ── the plan ───────────────────────────────────────────────────────────────

/**
 * What each level would remove from `projectRoot` as it stands. Reads only; writes nothing.
 *
 * The UI calls this to fill the purge confirmation, so every path in `purgeFiles` is one that
 * exists right now — the dialog can never promise to delete a file the user doesn't have.
 */
export function uninstallPlan(projectRoot: string, pluginRoot?: string): UninstallPlan {
  let settings: Settings = {};
  let settingsUnreadable = false;
  try {
    settings = readSettings(settingsPathFor(projectRoot));
  } catch {
    settingsUnreadable = true;
  }

  const hooks = settingsUnreadable ? [] : maestroHookIds(settings);
  const sessionFiles = SESSION_FILES.map((f) => `.claude/${f}`).filter((f) =>
    fs.existsSync(projectPath(projectRoot, f))
  );
  const legacyAgentSetting = !settingsUnreadable && settings.agent === "maestro";
  const purgeFiles = purgeTargets(projectRoot, pluginRoot);
  const scanFiles = secretScanFiles(projectRoot);

  return {
    projectRoot,
    hooks,
    sessionFiles,
    legacyAgentSetting,
    purgeFiles,
    purgeRemovesConfig: fs.existsSync(maestroJsonPath(projectRoot)),
    secretScanFiles: scanFiles,
    maestroTasks: findMaestroTasks(projectRoot),
    materializedReports: findMaterializedFiles(projectRoot, ".claude/reports"),
    materializedHandoffs: findMaterializedFiles(projectRoot, ".claude/handoffs"),
    empty:
      hooks.length === 0 &&
      sessionFiles.length === 0 &&
      !legacyAgentSetting &&
      purgeFiles.length === 0 &&
      scanFiles.length === 0,
    settingsUnreadable,
  };
}

// ── uninstall ──────────────────────────────────────────────────────────────

/**
 * Remove Maestro's runtime from `projectRoot`. Idempotent, and a no-op on a project that has
 * nothing installed — `report.noop` says so and nothing is written.
 *
 * Ordering mirrors install: the one thing that can refuse — an unparseable settings.json — is
 * checked before the first deletion. Without that preflight a purge could delete every script and
 * then fail to unregister the hooks that point at them, leaving the project firing hooks at files
 * that no longer exist.
 */
export async function uninstallRuntime(projectRoot: string, options: UninstallOptions = {}): Promise<UninstallReport> {
  const { purge = false, deleteMaestroTasks = false } = options;
  if (!projectRoot) throw new Error("No project is open.");
  if (!fs.existsSync(projectRoot)) throw new Error(`${projectRoot} does not exist.`);
  if (deleteMaestroTasks && !purge) throw new Error("deleteMaestroTasks requires purge.");

  // Preflight, all of it before the first deletion: the runtime manifest (which both the purge
  // targets and the closing status read) and the settings file. Either can refuse; neither may
  // refuse halfway through.
  const pluginRoot = requirePluginRoot(options.pluginRoot);
  const targets = purge ? purgeTargets(projectRoot, pluginRoot) : [];
  const settingsPath = settingsPathFor(projectRoot);
  const settings = readSettings(settingsPath);
  const localSettingsPath = localSettingsPathFor(projectRoot);
  const localSettings = fs.existsSync(localSettingsPath) ? readSettings(localSettingsPath) : null;

  const hooksRemoved = removeMaestroHooks(settings);
  let legacyAgentSettingRemoved = false;
  if (settings.agent === "maestro") {
    delete settings.agent;
    legacyAgentSettingRemoved = true;
  }
  const channelRuleRemoved = removeChannelAllowRule(settings, projectRoot);
  const denyRulesRemoved = removeApprovalDenyRules(settings);
  // `248`, `271`: the workers cache and worker-modules sandbox entries (read and write) live in settings.local.json, but a project whose file was
  // hand-moved may hold it here: drop it from both.
  const workersCacheEntries = workerSandboxEntries(projectRoot);
  // `327`: and the launch-record read entry, from allowRead only.
  const launchesEntries = launchesAllowReadEntries();
  const workersCacheShared = [
    removeSandboxReadWrite(settings, workersCacheEntries),
    removeSandboxAllowRead(settings, launchesEntries),
  ].includes(true);
  if (
    hooksRemoved.length > 0 ||
    legacyAgentSettingRemoved ||
    channelRuleRemoved ||
    denyRulesRemoved ||
    workersCacheShared
  ) {
    // A settings.json with nothing left in it once our hooks are gone is one the install created;
    // deleting it is what makes a purge leave the tree as it found it. Guarded on the object being
    // provably empty, so no key of the user's can be lost this way.
    if (purge && Object.keys(settings).length === 0) fs.rmSync(settingsPath, { force: true });
    else writeJsonAtomic(settingsPath, settings);
  }

  // `197`: the absolute channel rule lives in the clone-local settings.local.json; drop it (and a
  // legacy Write rule left there) too. A file that was only ours is deleted on purge, never otherwise.
  // `248`: the workers cache allowed write goes from this file too.
  const channelLocalRemoved = localSettings ? removeChannelAllowRule(localSettings, projectRoot) : false;
  const workersCacheLocal = localSettings
    ? [
        removeSandboxReadWrite(localSettings, workersCacheEntries),
        removeSandboxAllowRead(localSettings, launchesEntries),
      ].includes(true)
    : false;
  // `290`: a terminal `ignored`-mode install registered its hooks here; remove them from this file too.
  const localHooksRemoved = localSettings ? removeMaestroHooks(localSettings) : [];
  for (const id of localHooksRemoved) if (!hooksRemoved.includes(id)) hooksRemoved.push(id);
  if (localSettings && (channelLocalRemoved || workersCacheLocal || localHooksRemoved.length > 0)) {
    if (purge && Object.keys(localSettings).length === 0) fs.rmSync(localSettingsPath, { force: true });
    else writeJsonAtomic(localSettingsPath, localSettings);
  }

  const sessionFilesRemoved: string[] = [];
  for (const file of SESSION_FILES) {
    const rel = `.claude/${file}`;
    const abs = projectPath(projectRoot, rel);
    if (!fs.existsSync(abs)) continue;
    // `recursive` for `maestro_sessions/`, which is a directory; harmless for the three flat files.
    fs.rmSync(abs, { recursive: true, force: true });
    sessionFilesRemoved.push(rel);
  }

  // `066`: task claims — same ephemeral, unconditional-removal treatment as SESSION_FILES above,
  // but nested under .claude/maestro-tasks/ (user-authored, committed content) rather than
  // directly under .claude/, so it can't just be another SESSION_FILES entry (that array's paths
  // are all `.claude/<file>`). Independent of `maestroTasksDeleted` below: claims/ is never user
  // content the way the task .md files and status.json are, so it goes even on a default uninstall.
  const claimsRel = `${TASKS_SUBDIR}/${CLAIMS_DIR_NAME}`;
  const claimsAbs = projectPath(projectRoot, claimsRel);
  if (fs.existsSync(claimsAbs)) {
    fs.rmSync(claimsAbs, { recursive: true, force: true });
    sessionFilesRemoved.push(claimsRel);
  }
  // `420`: the test records of tasks in no epic (lone-test-record.ts): derived, git-ignored, removed like claims/.
  const testedRel = `${TASKS_SUBDIR}/tested`;
  const testedAbs = projectPath(projectRoot, testedRel);
  if (fs.existsSync(testedAbs)) {
    fs.rmSync(testedAbs, { recursive: true, force: true });
    sessionFilesRemoved.push(testedRel);
  }

  // `432`: every level removes the secret scan's hook files, only Maestro's, for the whole repository.
  const secretScan = removeSecretScan(projectRoot);

  const purged: string[] = [];
  for (const target of targets) {
    fs.rmSync(projectPath(projectRoot, target), { recursive: true, force: true });
    purged.push(target);
  }

  // Independent of the loop above on purpose: .claude/maestro-tasks/ is never in `targets`, so a
  // plain purge can't take it — only a purge that also opted into deleteMaestroTasks does.
  let maestroTasksDeleted = false;
  if (purge && deleteMaestroTasks) {
    const tasksDir = projectPath(projectRoot, TASKS_SUBDIR);
    if (fs.existsSync(tasksDir)) {
      fs.rmSync(tasksDir, { recursive: true, force: true });
      purged.push(TASKS_SUBDIR);
      maestroTasksDeleted = true;
    }
  }

  const dirsPruned = pruneEmptyDirs(projectRoot, [...purged, ...sessionFilesRemoved]);

  const status = await installStatus(projectRoot, pluginRoot);

  // No warning about the maestro plugin's own hooks here. It registers them globally and they do
  // keep firing in a project this uninstall just unregistered — which is the FALLBACK, not a fault:
  // the plugin's copy of each hook stands down only while the project registers its own
  // (hook-arbitration.ts), so removing those registrations is what hands the work back to it.
  const warnings: string[] = [];
  if (purge && status.configFile) {
    warnings.push(`${maestroJsonPath(projectRoot)} could not be deleted.`);
  }

  return {
    projectRoot,
    purge,
    hooksRemoved,
    sessionFilesRemoved,
    legacyAgentSettingRemoved,
    purged,
    maestroTasksDeleted,
    dirsPruned,
    configKept: fs.existsSync(maestroJsonPath(projectRoot)),
    materializedReports: findMaterializedFiles(projectRoot, ".claude/reports"),
    materializedHandoffs: findMaterializedFiles(projectRoot, ".claude/handoffs"),
    noop:
      hooksRemoved.length === 0 &&
      sessionFilesRemoved.length === 0 &&
      !legacyAgentSettingRemoved &&
      purged.length === 0 &&
      secretScan.removed.length === 0,
    secretScanRemoved: secretScan.removed,
    secretScanLines: secretScan.lines,
    warnings,
    status,
  };
}
