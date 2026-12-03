// Bundle entry for plugins/maestro/scripts/lib/maestro-worker-runtime.cjs.
//
// Backs the `maestro-worker-runtime.cjs` CLI (`175`): build or reuse a project's worker image and
// launch one containerized /maestro worker. `worker-runtime.ts` uses `fs`/`path`/`crypto` only and
// reaches `worktree.ts` (`fs`/`path`), so the bundle never pulls in `node:sqlite`. Every process
// spawn lives in the CLI, not here.

export {
  WORKER_RUNTIME_ENV,
  WORKER_RUNTIME_SCRIPT,
  CONTAINER_APPROVALS_DIR,
  WORKER_TOKEN_REL,
  READONLY_PATHS,
  GIT_WRITABLE_PATHS,
  GIT_REQUIRED_DIRS,
  WORKER_BASE_ENV,
  WORKER_BRANCH_ENV,
  REF_GUARD_MARKER,
  REF_GUARD_READONLY_PATHS,
  REF_GUARD_LOCK_NOTE,
  refGuardScript,
  installRefGuard,
  KNOWN_HOOK_PACKAGES,
  detectHookPackages,
  resolveWorkerRuntime,
  resolveWorkerCodeMode,
  resolveCodeModeModel,
  CODE_MODE_ENV,
  dockerLaunchCommandFor,
  WORKER_TRANSCRIPTS_REL,
  workerTranscriptDir,
  transcriptProjectKey,
  containerTranscriptDir,
  latestTranscriptSession,
  resumableSession,
  removeWorkerTranscripts,
  filterSettingsLocal,
  workerMounts,
  moduleMounts,
  moduleFolderName,
  workerModulesDir,
  removeWorkerModules,
  pnpmStoreVolumeName,
  workspaceModuleDirs,
  worktreePackageManager,
  installCommandFor,
  workerInstallArgs,
  workerPrepareArgs,
  CONTAINER_PNPM_STORE,
  JUST_NPM_PACKAGE,
  mountArg,
  workerRunArgs,
  containerNameFor,
  worktreeMountPath,
  readWorkerToken,
  tokenSetupMessage,
  enabledPluginIds,
  pinPlugins,
  parsePackageSpecs,
  hookPackagesFor,
  imageTagInputs,
  imageTag,
  containerSettingsOverride,
  liftReadBlock,
  TAG_INPUTS_LABEL,
  tagInputsLabelValue,
  parseTagInputsLabel,
  diffTagInputs,
  missingImageMessage,
  claudeJsonFor,
  trustedPaths,
  isExcludedName,
  isExcludedPath,
  dockerignoreText,
  knownMarketplacesJsonFor,
  managedSettingsJson,
  installedPluginsJsonFor,
  userSettingsJsonFor,
  imagePluginProbe,
  parseProbeOutput,
  missingPluginMessage,
  isContainerWorker,
  refreshRuntimeWords,
  parsePackageManager,
  detectToolchain,
  packageManagerInstall,
  EMPTY_TOOLCHAIN,
  dockerfileFor,
  gatherImageSpec,
  writeBuildContext,
  isMarketplaceExcluded,
  WORKER_IMAGE_PREFIX,
  PROJECT_LABEL,
  projectLabelFor,
  planPrune,
  formatBytes,
  formatPrune,
} from "../worker-runtime.js";

// `181`: the per-project image lock, taken by `image` and by a real `prune`. `fs`/`path`/`crypto` only.
export {
  workerLockDir,
  acquireWorkerLock,
  describeLockHolder,
  readLockOwner,
  isProcessAlive,
  WORKER_LOCK_REL,
  WORKER_LOCK_TIMEOUT_MS,
} from "../worker-lock.js";

// `191`: the launcher stamps the tracker and epic state before a container starts. `fs`/`path`/`crypto` only.
export { stampSharedFiles } from "../shared-stamp.js";
// `180`: the prune's docker side, with the runner injected (the launcher passes spawnSync; tests pass a fake).
export { runPrune, PRUNE_INSPECT_FORMAT } from "../worker-prune.js";
export type { DockerRun, DockerResult, PruneRequest, PruneOutcome } from "../worker-prune.js";

// `177`, `194`: the launcher mounts the approvals directory only when `manager_approval` or
// `approvals_in_manager` is on.
export { resolveManagerApproval, resolveApprovalsInManager, approvalsDir } from "../manager-approval.js";
