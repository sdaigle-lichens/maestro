// Bundle entry for plugins/maestro/scripts/lib/maestro-worker-runtime.cjs.
//
// Backs the `maestro-worker-runtime.cjs` CLI (`175`): build or reuse a project's worker image and
// launch one containerized /maestro worker. `worker-runtime.ts` uses `fs`/`path`/`crypto` only and
// reaches `worktree.ts` (`fs`/`path`), so the bundle never pulls in `node:sqlite`. Every process
// spawn lives in the CLI, not here.

export {
  hookStateFor,
  writeStateFile,
  readStateFile,
  startHerdrRelay,
  herdrStateScript,
  HERDR_STATE_FILE_NAME,
  HERDR_STATE_FILE_ENV,
} from "../worker-herdr-relay.js";

export {
  WORKER_RUNTIME_ENV,
  WORKER_RUNTIME_SCRIPT,
  CONTAINER_APPROVALS_DIR,
  WORKER_TOKEN_REL,
  READONLY_PATHS,
  SHARED_WRITABLE_DIRS,
  WORKER_WORKTREE_ENV,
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
  CODE_MODE_FILE,
  saveConversationCodeMode,
  readConversationCodeMode,
  resolveResumeCodeMode,
  removeWorkerTranscripts,
  filterSettingsLocal,
  workerMounts,
  worktreeAdminDir,
  moduleMounts,
  moduleFolderName,
  workerModulesDir,
  workerProjectSegment,
  removeWorkerModules,
  recordWorkerModulesTask,
  pnpmStoreVolumeName,
  workspaceModuleDirs,
  worktreePackageManager,
  installCommandFor,
  workerInstallArgs,
  workerPrepareArgs,
  // `329`: a prepare step that reported its worktree NOT ready stops the launch.
  prepareNotReadyReason,
  prepareRefusalMessage,
  CONTAINER_PNPM_STORE,
  JUST_NPM_PACKAGE,
  mountArg,
  workerRunArgs,
  containerNameFor,
  worktreeMountPath,
  // `285`: a Docker worker's env file and credentials folder, checked at every launch and resume.
  CONTAINER_CREDENTIALS_DIR,
  CREDENTIALS_DIR_ENV,
  CREDENTIALS_DIR_PATTERNS,
  checkWorkerSecrets,
  parseWorkerSecrets,
  checkEnvFileText,
  launcherEnvNames,
  reservedEnvReason,
  protectedPathReason,
  readWorkerToken,
  tokenSetupMessage,
  enabledPluginIds,
  pinPlugins,
  // `279`: the plugins the image leaves out (`@builtin` ones and the project's skip list).
  isBuiltinPlugin,
  parseWorkerSkipPlugins,
  parsePackageSpecs,
  hookPackagesFor,
  imageTagInputs,
  imageTag,
  containerSettingsOverride,
  liftReadBlock,
  containerSettingsCopy,
  containerProjectHooks,
  launchManagedSettingsJson,
  launchEnvPins,
  worktreeSettingsPlan,
  launchCwd,
  freshLaunchDir,
  CONTAINER_MANAGED_SETTINGS,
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
  cacheMarketplaceJson,
  managedSettingsJson,
  secretFileDenyRules,
  SECRET_FILE_PATTERNS,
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
  // `286`: the worker_image.dockerfile fragment check and reader.
  checkDockerfileFragment,
  readDockerfileFragment,
  writeBuildContext,
  isMarketplaceExcluded,
  WORKER_IMAGE_PREFIX,
  PROJECT_LABEL,
  projectLabelFor,
} from "../worker-runtime.js";
// `287`: the worker's compose services (the setting's reader and the project name; the docker side is below).
export { parseWorkerServices, servicesProjectName } from "../worker-services-config.js";
// `355`: the image record the build writes, `image --check` reads and prune removes.
export {
  IMAGE_RECORD_FILE,
  imageRecordPath,
  writeImageRecord,
  readImageRecord,
  removeImageRecord,
  pruneImageRecord,
  checkImageRecord,
  unknownImageCheck,
} from "../worker-image-record.js";
// `180`: prune's pure planning and report text (the docker side is `runPrune`, below).
export { planPrune, formatBytes, formatPrune } from "../worker-prune-plan.js";

// `283`: the host user's status line for the launch-time settings. `fs`/`path` only.
export { hostStatusLine } from "../worker-status-line.js";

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
export { ensureScopeTurnDirs } from "../merge-turn-files.js";
// `180`: the prune's docker side, with the runner injected (the launcher passes spawnSync; tests pass a fake).
export { runPrune, PRUNE_INSPECT_FORMAT, PRUNE_REPORT_MARKER, dockerDataDirCandidates } from "../worker-prune.js";
export type { DockerRun, DockerResult, PruneRequest, PruneOutcome, PruneReport, HostFree } from "../worker-prune.js";
// `287`: start (launch and resume), stop (normal exit) and prune a worker's compose services, runner injected.
export {
  startWorkerServices,
  stopWorkerServices,
  pruneWorkerServices,
  runStepsHoldingServices,
} from "../worker-services.js";

// `339`: the pinned image build's inputs, read from the default branch's commit (git runner injected).
export { committedImageInputs, IMAGE_CONFIG_KEYS } from "../worker-image-inputs.js";
export type { CommittedImageInputs } from "../worker-image-inputs.js";

// `177`, `194`: the launcher mounts the approvals directory only when `manager_approval` or
// `approvals_in_manager` is on.
export { resolveManagerApproval, resolveApprovalsInManager, approvalsDir } from "../manager-approval.js";
