# The `maestro-worker-runtime` bundle

The Docker worker launcher's logic, called by `maestro-worker-runtime.cjs` as `rt.<name>`. The `216` test
checks those calls against the generated lib; the exceptions below are what it misses. No `node:sqlite`.
Full export list: `plugin-entries/maestro-worker-runtime.ts`. `maestro-epic` and
`maestro-stop-instructions` also carry `worker-runtime.ts`, so an edit there moves all three. What each
feature does for a worker is in `workers-and-landing`.

## `worker-runtime.ts`

- **Image**: `imageTag`, `gatherImageSpec`, `dockerfileFor`, `cacheMarketplaceJson`; `TAG_INPUTS_LABEL`,
  `tagInputsLabelValue`, `parseTagInputsLabel`, `diffTagInputs`, `missingImageMessage` (the image records
  its tag inputs as a label, so a missing image names what changed); `imagePluginProbe`,
  `parseProbeOutput`, `missingPluginMessage`.
  - `checkDockerfileFragment`, `readDockerfileFragment` (`286`: `worker_image.dockerfile`),
    `isBuiltinPlugin` and `parseWorkerSkipPlugins` (`279`) are reached through `gatherImageSpec` and
    `dockerfileFor`, not `rt.<name>`, so **the `216` test does not cover them**. Stale: a project that sets
    `dockerfile` is refused for an unknown `worker_image` key; `worker_skip_plugins` is ignored with no
    error.
- **Toolchain**: `parsePackageManager`, `detectToolchain`, `packageManagerInstall`, `EMPTY_TOOLCHAIN`,
  `refreshRuntimeWords`.
- **Settings**: `launchManagedSettingsJson`, `launchEnvPins`, `worktreeSettingsPlan`, `freshLaunchDir`
  (called as `rt.`); `launchCwd` and `CONTAINER_MANAGED_SETTINGS` (not called through `rt.`);
  `userSettingsJsonFor`, `liftReadBlock` (the settings copy without the read block),
  `containerSettingsCopy`, `containerProjectHooks`. `containerSettingsOverride(worktreePath, …)` takes an
  optional third argument, `hooksRoot`: an older caller gets no Maestro hooks in the override.
- **Mounts**: `GIT_WRITABLE_PATHS`, `GIT_REQUIRED_DIRS` (the `.git` subpaths a worker may write, so it never
  overwrites the host's index or refs), `installRefGuard`, `refGuardScript`, `WORKER_BRANCH_ENV`,
  `worktreeAdminDir`, `WORKER_BASE_ENV` (`MAESTRO_WORKER_BASE`).
  `SHARED_WRITABLE_DIRS` (the `.claude` shared-record folders laid back writable over the read-only main
  checkout; missing ones are created before mounting) and `WORKER_WORKTREE_ENV`
  (`MAESTRO_WORKER_WORKTREE`).
- **Secrets**: `secretFileDenyRules`, `SECRET_FILE_PATTERNS`, `CREDENTIALS_DIR_PATTERNS` (the
  `Read`/`Edit` deny rules in a worker's managed settings); `CONTAINER_CREDENTIALS_DIR`,
  `CREDENTIALS_DIR_ENV`, `checkWorkerSecrets` (runs before docker is touched), `parseWorkerSecrets`,
  `checkEnvFileText`, `launcherEnvNames`, `reservedEnvReason`, `protectedPathReason`.
- **Code Mode**: `resolveWorkerCodeMode`, `resolveCodeModeModel`, `CODE_MODE_ENV`; `CODE_MODE_FILE`,
  `saveConversationCodeMode`, `readConversationCodeMode`, `resolveResumeCodeMode` (a fresh launch writes
  `maestro-code-mode` into the kept transcript folder; `--resume` prefers that file, then the epic's worker
  record, then `maestro.json`).
- `isContainerWorker` (from `docker-worker.ts`), `resolveApprovalsInManager`, the transcript helpers behind
  `--resume`, and `recordWorkerModulesTask` (`282`, called in a try/catch).

## Other modules

- `worker-lock.ts`: `workerLockDir`, `acquireWorkerLock`, `describeLockHolder`, `readLockOwner`,
  `WORKER_LOCK_REL`, `WORKER_LOCK_TIMEOUT_MS`. Not carried by `maestro-epic`.
- `worker-status-line.ts`: `hostStatusLine` (the host user's `statusLine` for a worker's settings).
- `shared-stamp.ts`: `stampSharedFiles`; also imported by `epics.ts`, `tasks.ts` and
  `agent-fork-record.ts`, so most bundles carry it.
- `merge-turn-files.ts`: `ensureScopeTurnDirs`, called with no guard right after `rt.stampSharedFiles`, so a
  stale bundle fails the launch.
- `worker-image-inputs.ts` (`339`): `committedImageInputs`, `IMAGE_CONFIG_KEYS` (the image keys of
  `maestro.json` and the Dockerfile fragment, read from the default branch's **commit**).
- `worker-image-record.ts` (`355`): `IMAGE_RECORD_FILE`, `imageRecordPath`, `writeImageRecord`,
  `readImageRecord`, `removeImageRecord`, `pruneImageRecord`, `checkImageRecord`, `unknownImageCheck`.
  Behind `image`, `image --check` and `prune`.
- `worker-prune.ts`, `worker-prune-plan.ts`: `PRUNE_REPORT_MARKER` (`prune --build-cache --json` prints one
  `MAESTRO_PRUNE_REPORT <json>` line), `dockerDataDirCandidates` (the folders the host free-space probe
  walks). The report types live in `types.ts`, re-exported from `contracts.ts`, so the renderer-safe
  `shared/ipc.ts` can name them.
- `worker-services.ts`, `worker-services-config.ts` (`287`): `parseWorkerServices`, `servicesProjectName`,
  `startWorkerServices` (launch and resume), `stopWorkerServices` (normal exit), `pruneWorkerServices`,
  `runStepsHoldingServices`. The docker runner is injected.
- `manager-approval.ts`: `resolveManagerApproval`, `approvalsDir` (the approvals mount).

`parseWorkerImage`, `worker_services` and `worker_skip_plugins` have arms in `config.ts`'s `mergeSlice`, so
adding such a key also moves `maestro-epic` and `maestro-rule-move`.

## Calls the `216` test does not see

- `skillLib.<name>` from `maestro-skill-availability`, required with no try/catch: `writableHolder` and
  `pinnedToolCheck` (the pinned build refuses a plugin or marketplace folder a sandboxed session can
  write).
- The epic bundle's `writeLaunchRecord`, `launchPane` and `writeLaunchFailed`: see
  [the epic bundle](epic-bundle.md).

## Lists kept in step by hand

These hooks require no bundle for the value and spell it literally, so no rebuild carries an edit:

| Script | Must match |
| --- | --- |
| `maestro-secret-guard.js` | `SECRET_FILE_PATTERNS`, `CONTAINER_CREDENTIALS_DIR` |
| `maestro-inject-agent-context.js` | `WORKER_WORKTREE_ENV`, `SHARED_WRITABLE_DIRS` |
