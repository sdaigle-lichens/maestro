// Bundle entry for plugins/maestro/scripts/lib/maestro-skill-availability.cjs.
//
// `maestro-install.js` (the terminal installer) seeds a fresh config with the same optional-skill
// decision the desktop app makes, and `maestro-stale-refs.cjs` (run by /maestro-update) reports the
// skill ids an existing config references that no longer resolve. Both call the functions the app
// calls, so the two paths cannot disagree about what is available. Pure `fs`; no sqlite.
//
// `309`: `isSandboxed` is re-exported for `maestro-task-status.cjs`, whose per-file rule for a hidden
// user settings file needs the same "is this command inside Claude Code's Bash sandbox" signal.

export {
  seedSkillsFor,
  findStaleSkillRefs,
  readSkillSources,
  whyUnavailable,
  isSandboxed,
} from "../skill-availability.js";
export type { SeedSkills, StaleRefsReport } from "../skill-availability.js";

export { planPrLanding, type PrLandingPlan } from "../landing-pr.js";

// `312`: the one list of user settings files, for `maestro-sandbox-allow.cjs --user-settings` and
// `maestro-task-status.cjs user-settings` (both already load this lib).
export { userConfigDirs, userSettingsFiles, type UserConfigDirs } from "../user-settings-files.js";

// `290`: whether the protected plugin delivers Maestro's hooks (so an install registers none in settings),
// the settings edit that removes the project-local form, and the task worktrees still on it.
export {
  hookDelivery,
  undeliveredHooks,
  removeMaestroHooks,
  registersMaestroHooks,
  linkedWorktrees,
  oldFormWorktrees,
  type HookDelivery,
} from "../hook-delivery.js";

// `289`: the protected plugin copy a sandbox-excluded command runs from, the exclusions themselves, their
// printed form, and the hardening a pinned excluded run applies first. Loaded by maestro-sandbox-allow.cjs and
// by every excluded script (maestro-task-status, -epic, -agent-forks, -render-orchestrator) from its own folder.
export {
  EXCLUDED_IDS,
  HOST_ONLY_IDS,
  USER_RUN_IDS,
  PINNED_COMMANDS_MIN_VERSION,
  tooOldForPinnedCommands,
  protectedScriptOr,
  RETIRED_EXCLUDED,
  isRetiredExcluded,
  isOursAbsoluteExcluded,
  protectedPluginCopy,
  isProtectedCopy,
  excludedCommands,
  excludedCommandText,
  unprotectedCommandText,
  protectedCommandFor,
  excludedCommandHint,
  readUserSettingsStates,
  workerWritableRoots,
  driverOverrides,
  programOverrides,
  safeGitEnv,
  installerGitEnv,
  hardenedGitEnvFor,
  hardenExcludedRun,
  applyExcludedRun,
  verifiedCheckouts,
  checkoutHolding,
  gitActsFrom,
  pinnedGitEnv,
  pinGitSpawns,
  planGitSpawn,
  shellGitPlan,
  gitGlobalOptions,
  pinInstallerGit,
  NO_REPOSITORY,
  PINNED_GIT_VAR,
  SCRATCH_OBJECTS,
  makeScratchObjects,
  darwinScratchParents,
  linkOnPath,
  // `339`: the pinned image build refuses a plugin or marketplace folder a sandboxed session can write.
  writableHolder,
  pinnedToolCheck,
  userEntryRunsWritableFile,
  shellWord,
  // `344`: the report reconcile's refusal names the exact command to run instead.
  protectedCommandWithWhy,
  type ExcludedId,
  type PrintableId,
  type ExcludedEntry,
  type ProtectedCopy,
  type NoProtectedCopy,
  type HardenedRun,
  type GitRun,
  type VerifiedCheckout,
  type ChildProcessModule,
} from "../protected-plugin.js";

// `407`: the one reading of the Docker worker marker, for the plugin scripts that load only this bundle.
export { isContainerWorker } from "../docker-worker.js";

// `432`: the secret scan's git hook, for both installers, both uninstallers, the hook CLI and the run-start check.
export {
  SECRET_SCAN_MARKER,
  SECRET_SCAN_SCRIPT,
  SECRET_SCAN_RUNNER,
  SECRET_SCAN_KEY,
  USER_HOOK_LINE,
  repoDirs,
  secretScanSetting,
  applySecretScan,
  secretScanStatus,
  secretScanNotice,
  removeSecretScan,
  removalCommand,
  type ScanRunner,
  type SecretScanReport,
  type SecretScanStatus,
  type SecretScanRemoval,
} from "../secret-scan-hook.js";
