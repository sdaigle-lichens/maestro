---
name: plugin-libs-parity
description: "How src/core reaches the plugin's hooks: build-plugin-libs.mjs bundles plugin-entries/*.ts into committed CJS in plugins/maestro/scripts/lib. Use when a src/core edit isn't reaching a hook, a bundle diff looks spurious, before changing an export, or before saying a subcommand doesn't exist."
metadata:
  type: concept-skill
  version: "3.96"
  last-update: d58d544fcf90071f394923c227f4700f80e23714
---

# Core ↔ plugin parity

Some logic is needed by **both** the desktop app and the standalone scripts the plugin ships — and
those scripts run under bare `node` with no `node_modules`, sometimes after being copied into a
project's `.claude/scripts/`. They cannot import from this workspace, and there is no build step
where they run, which is why `plugins/maestro/scripts/lib/*.cjs` are **generated and committed**
bundles rather than built at install time. `apps/maestro/src/core` is the source.

```
src/core/*.ts  →  src/core/plugin-entries/<name>.ts  →  esbuild  →  plugins/maestro/scripts/lib/<name>.cjs
```

Regenerate with `pnpm --filter maestro build:plugin-libs`.

What this skill covers, in order: the quiet failure (a stale bundle), the hand-written scripts to
search before calling a subcommand missing, the export-superset rule, the twenty-one entries and which
are copied into projects, the two bundles (`maestro-session`, `maestro-agent-sync`) that must stay
free of `node:sqlite`, `maestro-tasks.cjs` as the one hand-maintained lib, the mirror refresh, and
why the build pins its working directory and tsconfig (a wrong tsconfig silently drops `"use strict"`).

## This fails quietly — the single most important fact here

The build script's own header says it: **if it stops producing correct output, the committed `.cjs`
files keep working.** The symptom is an edit to a source module that stops reaching the plugin while
the hooks go on running the old behaviour. Since `066` one test does catch a stale bundle —
`parity.test.ts`'s "generated bundle freshness (066)" rebuilds into a scratch dir and diffs every
committed lib — but it only fires if the suite is run, and it cannot notice a build that is wrong in
a way both the fresh and the committed output share (a lost `"use strict"`, a dropped entry).

So after changing anything in `plugin-entries/` or in a `src/core` module one of them pulls in,
re-run the build and **read `git diff plugins/maestro/scripts/lib/`** rather than trusting green
tests. The root `CLAUDE.md` states the same rule.

**`contracts.ts` counts as "a module one of them pulls in", even though no `plugin-entries/*.ts`
imports it directly (`045`).** Several entries import a `src/core` module that in turn imports a
type or a value export (`EDITABLE_AGENT_SOURCES` and friends) from it. So **a commit that touches
`contracts.ts` needs `build:plugin-libs`**, whether or not it touches `plugin-entries/*.ts` — easy
to miss precisely because the diff that triggers it never touches `plugin-entries/` at all.

Three recorded instances of this one failure, each worse than the last:

- **`045`** — `maestro-agent-sync`, `maestro-agent-types` and `maestro-skill-tags` were already stale
  against `contracts.ts` before that task's own edits, most likely from an earlier commit that
  touched `contracts.ts` without re-running the build. No symptom at all; it sat unnoticed.
- **`053`** — `052` landed the `infra`-only seed profile (`isInfraOnlyChain`/`buildInfraWorkflow`, a
  chain-dependent `seededAgentNames()` in `seed.ts`, the `infra` category in `detect.ts`, plus the
  stores six other entries pull from) without rebuilding. `lib/maestro-seed.cjs` and six siblings
  kept exporting pre-`052` behaviour, so the terminal install path (`maestro-install.js`, which
  `require`s them) seeded the old six-workflow graph for an infrastructure repo while the app's
  `defaultV3Config` seeded the new three-workflow one. Every test green; found a task later.
- **`066`** — `CLAIM_IDLE_CAP_MS` was added to `handoff-channels.ts` and re-exported from
  `maestro-session`, but both `plugins/maestro/scripts/lib/maestro-session.cjs` and
  `.claude/scripts/lib/maestro-session.cjs` were committed without a rebuild. This one didn't keep
  old behaviour, it silently disabled the feature the commit shipped: `maestro-task-status.cjs`
  destructures `CLAIM_IDLE_CAP_MS` out of that bundle, got `undefined`, and `isSessionLive`'s
  `now - mtime <= undefined` is `false` for every claim — the shipped CLI could create a claim but
  never see one as live. Only `test/core/task-claims-cli.test.ts`'s 3 failures signalled it, caught
  only because @reviewer ran the suite against the committed diff rather than the implementer's own
  green run. Fixed by rebuilding **and** mirroring the `.claude/scripts/lib/` copy by hand.

## Before saying a subcommand or option does not exist

The entries are not the whole plugin. Subcommands, flags and usage text mostly live in the
**hand-written** scripts (`plugins/maestro/scripts/*.cjs` and `*.js`, such as `maestro-epic.cjs` and
`maestro-task-status.cjs`), which have no source under `src/core`. Before you conclude that a
subcommand, option or function does not exist, or write its name in a skill, a template or a message,
search all three places: `apps/maestro/src/core/` (with `plugin-entries/`), `plugins/maestro/scripts/`
and the built `plugins/maestro/scripts/lib/`. In `221` a search of the entries alone missed a
subcommand defined in a hand-written script, and the manager skill shipped with a wrong name.

## The export surface is a superset, not an identity

Each bundle's export list must stay a **superset** of what the hook scripts `require()` — adding an
export is safe, renaming or removing one breaks a script that runs outside this workspace (from the
marketplace cache, or from a copy inside someone else's project). `test/core/parity.test.ts` asserts
the original name list is still all there, not that the lists match exactly. `maestro-session.ts`
grew `projectOwnsHook` this way, which is how the hook-arbitration guard reaches the plugin's hook
scripts at all.

**A name kept but given a different ARITY is the break the superset rule does not catch, and `064`
produced one.** `sessionLogPath` went from `(claudeDir)` to `(claudeDir, sessionId)`: the export is
still there, the name list still passes, and an old caller passing one argument now gets `null`
(`sessionPathsFor` rejects `undefined` as a session id) rather than a `TypeError` — a silent wrong
answer instead of a crash. When you must change a signature in a bundle, grep the `.js`/`.cjs` hook
scripts for the name across `plugins/maestro/scripts/` rather than trusting the export assertion.

Related, same task: `SESSION_LOG_FILE` is now an alias for `SESSION_LOG_NAME` with **no live
callers** — retained solely because this rule forbids removing it. An export you find with no
callers is probably load-bearing for exactly that reason; check before deleting it.

**`292`: the container's managed settings and start directory.** `maestro-worker-runtime` adds `launchManagedSettingsJson`, `launchEnvPins`, `worktreeSettingsPlan`, `launchCwd`, `freshLaunchDir` and `CONTAINER_MANAGED_SETTINGS` (all from `worker-runtime.ts`). The launcher calls `launchManagedSettingsJson`, `launchEnvPins`, `worktreeSettingsPlan` and `freshLaunchDir` as `rt.<name>`, so `216` covers them; `launchCwd` and `CONTAINER_MANAGED_SETTINGS` are not called through `rt.`. `grep -c "node:sqlite"` on the bundle stays `0`.

**`216`: the launcher's own calls.** `plugins/maestro/scripts/maestro-worker-runtime.cjs` calls each worker-runtime helper as `rt.<name>`. Each one must be exported by `plugin-entries/maestro-worker-runtime.ts`, or the launcher fails only when a Docker worker starts. `apps/maestro/test/core/worker-launcher-lib-216.test.ts` checks every `rt.<name>` against the generated `lib/maestro-worker-runtime.cjs`. Export a helper from the entry before the launcher uses it.

`407`: the shell names and the Docker worker marker are plain modules with no imports. `shell-names.ts` (`SHELL_NAMES`, `BUSYBOX`, `isShellProgram`) is read by `protected-plugin.ts`, `approval-guard.ts`, `hook-arbitration.ts`, `session-heartbeat.ts` and `worker-hook-proof.ts`; `docker-worker.ts` (`isContainerWorker`, `shExitUnlessContainerWorker`) by `worker-runtime.ts`. Their bundles (`maestro-session`, `maestro-skill-availability`, `maestro-stop-instructions`, `maestro-worker-runtime`) regenerate with them: after an edit, rebuild and read the `lib/` diff. The approval guard's `INTERPRETER_RUN` literal in `maestro-approval-guard.js` is not a bundle import; it is tested against `SHELL_NAMES`. `408`: `git-spawn-wrappers.ts` (`WRAPPER_NAMES`, `wrappedRuns`, `setterAt`) is a leaf with no imports, imported only by `protected-plugin.ts`, so it rides every bundle that carries that file (`maestro-skill-availability` among them) and needs the same rebuild and `lib/` diff read.

## The twenty-one generated entries

`maestro-session`, `maestro-skill-regions`, `maestro-seed` (also re-exports `maestroConfigRefusal` from `config-usable.ts`, `096` — rebuild after editing that file; `173`: `seed.ts` imports `manager-review-label.ts`, and `183`: `scribe-test-label.ts` (the scribe → test edge), and `192`: `skill-lists.ts`, so an edit to any of them reaches this bundle too), `maestro-skill-tags`,
`maestro-report-defaults`, `maestro-project-tags`, `maestro-agent-project-tags`,
`maestro-agent-types`, `maestro-skill-availability` (`090`: seeds and the stale-reference check; `142` adds the disable decision, `skillDisabledReason`/`isSkillListed`/`readDisableRules`, which `discoverSkills` also imports, so an edit here changes the app's skill lists too; `193` adds `planPrLanding` and `PrLandingPlan` from `landing-pr.ts`, which imports `landing-guards.ts`, so the bundle also moves with that file; `collectSkillRefs` in `skill-availability.ts` now counts `pr_skill` as a skill reference; `226` adds `readJsonChecked`, `UnreadableFile` and the `unconfirmed`/`unconfirmedNote` report fields, so an edit there needs the rebuild too; `306` changes what the stale-reference check answers without renaming anything: inside the Bash sandbox (`isSandboxed`, which reads `SANDBOX_RUNTIME=1` from the environment at hook time, not the project's `sandbox.enabled`), a missing user `settings.json` is an `UnreadableFile` marked `hidden`, which leaves a plugin skill unconfirmed only when `installed_plugins.json` records that plugin at user scope (`SkillSources.userScopePlugins`), and `unconfirmedNote` then names an outside-the-sandbox re-check (`StaleRefsOptions.recheckCommand`; `maestro-stale-refs.cjs` relies on it). `readSkillSettings`, `readSkillSources` and `findStaleSkillRefs` only gained optional trailing arguments, so old callers still work, but a stale bundle keeps calling the hidden file absent; `309` exports `isSandboxed` itself, which three hand-written scripts require from this bundle inside a try/catch: `maestro-task-status.cjs` (`sandboxedNow`, behind its per-file rule for a hidden user settings file and the `user-settings` command), `maestro-sandbox-allow.cjs` and `maestro-worker-runtime.cjs` (`userSettingsHidden`). A stale bundle without the export throws inside that try/catch, so every caller silently reads "outside the sandbox", the pre-`309` behaviour; `312` adds `userConfigDirs`, `userSettingsFiles` and the `UserConfigDirs` type from the new `user-settings-files.ts` (`node:os`/`node:path` only): the one list of user settings files, which `maestro-sandbox-allow.cjs` (`--user-settings`) and `maestro-task-status.cjs` (`user-settings`) both require from this bundle with no try/catch, so a stale bundle without them fails those commands with a `TypeError` instead of degrading; `289` adds all of `protected-plugin.ts`, see the `289` bullet below; `290` adds `hook-delivery.ts`, see the `290` bullet), `maestro-agent-sync` (`031`),
`maestro-handoff-defaults` (`033`), `maestro-workflow-spec` (`063`), `maestro-team-meeting`,
`maestro-agent-fork`, `maestro-rule-move` (`081`), `maestro-skill-lists` (`089`: `resolveSkillLists`, behind both Step-1/end-skills scripts; `193` adds `prSkill`, `PR_LANDING_SKILL`, `BUILT_IN_LANDING_SKILLS` and `DEFAULT_PR_SKILL`) and `maestro-epic` (`084`: epics, the report
inbox; `085`: cross-epic notes, adding `listEpicSummaries`, `checkNoteRoute`, `writeNote` and
`formatInboxEntry`; `125`: the spawn list, adding `DEFAULT_SPAWN_CAP`, `workerNameFor`,
`launchCommandFor`, `readyTasks` and `formatReady`; `132`: manager review, adding
`MANAGER_REDIRECT_CAP`, `REVIEW_VERDICTS`, `isReviewVerdict`, `reviewHistory`, `writeReviewRequest`
and `recordReviewVerdict`, and pulling in `human-review-gate.ts`, which imports nothing;
`maestro-human-review-gate.js` requires `epicOfTask`/`readEpicState` from it; `158`: epic
boundaries, adding `runEpicBoundary` and `formatBoundary` from `epic-boundary.ts`, which imports
`node:child_process` for read-only git calls; copied into projects, no `node:sqlite`). `170`: `maestro-epic` also takes `checkReportCommit`, `shaCandidates`, `declaresDone` and `taskStatusOf` from `landing-guards.ts` (the report's commit guard). `173`: `epics.ts` claims review ids from the inbox, and `epic-boundary.ts`'s end check reads `unacknowledgedHandles`; neither is a new export of the bundle, so the list above is unchanged. `175`: `maestro-worker-runtime` is the eighteenth entry (`worker-runtime.ts`: the container launcher's image tag, mount list and settings filter; `fs`/`path`/`crypto` only (through `worktree.ts`), copied into projects, `grep -c "node:sqlite"` on the committed `.cjs` stays `0`). `176`: `maestro-epic` now also re-exports `isContainerWorker` from `worker-runtime.ts`, a new import edge from the epic bundle into that module, plus the `watch` helpers from `epics.ts` (`newInboxAnnouncements`, `inboxPointer`, `deliveryWords`, `reviewDeliveryWords`, `MANAGER_MESSAGE_MARKER`, `isValidPaneId`, `WATCH_*`); `maestro-worker-runtime` adds `userSettingsJsonFor`, `imagePluginProbe`, `parseProbeOutput`, `missingPluginMessage` and `isContainerWorker`. `177`: `manager-approval.ts` (`fs`/`path`/`crypto` only) is pulled into `maestro-epic` (the approve, approval-escalate and approval-check commands, and the gate's recorder) and into `maestro-worker-runtime` (the approvals mount); `maestro-session` is unchanged because the gate takes the manager-approval verdict as an argument. The hook script reads the epic bundle lazily, so an older install without it still works. `grep -c "node:sqlite"` stays `0` on both bundles. `179`: `maestro-worker-runtime` adds `refreshRuntimeWords`, `parsePackageManager`, `detectToolchain`, `packageManagerInstall` and `EMPTY_TOOLCHAIN`; `maestro-epic` re-exports `refreshRuntimeWords` (used by `maestro-task-status.cjs`'s refresh hint). Still `fs`/`path`/`crypto` only; the grep stays `0`. `181`: `worker-lock.ts` (`fs`/`path`/`crypto`, through `worker-runtime.ts`) rides `maestro-worker-runtime` only (`workerLockDir`, `acquireWorkerLock`, `describeLockHolder`, `readLockOwner`, `isProcessAlive`, `WORKER_LOCK_REL`, `WORKER_LOCK_TIMEOUT_MS`); `maestro-epic` does not import it. `maestro-epic` adds the per-worker recorded settings from `epics.ts` (`currentLaunchSettings`, `recordedManagerApproval`, `managerApprovalForTask`) and re-exports `gateManagerApproval` from `human-review-gate.ts` (a worker's recorded `manager_approval` wins over the live config). `maestro-rule-move` also regenerates, because it `readConfig`s from `config.ts`, which now carries the `worker-runtime` arm of `mergeSlice`. The grep stays `0` on all three. `186`: `maestro-worker-runtime` replaces `CONTAINER_SETTINGS_OVERRIDE` with `containerSettingsOverride(worktreePath)` and adds `liftReadBlock` (the settings copy without the read block); `grep -c "node:sqlite"` stays `0`. `184`: `maestro-worker-runtime` adds `TAG_INPUTS_LABEL`, `tagInputsLabelValue`, `parseTagInputsLabel`, `diffTagInputs` and `missingImageMessage` (the image records its tag inputs as a label, so a missing image names what changed). No new imports in `worker-runtime.ts`; the grep stays `0`. `189`: `maestro-worker-runtime` adds `GIT_WRITABLE_PATHS` and `GIT_REQUIRED_DIRS` (the `.git` subpaths a Docker worker may write, so it never overwrites the host's index or refs) and `WORKER_BASE_ENV` (`MAESTRO_WORKER_BASE`); `maestro-epic` re-exports `WORKER_BASE_ENV` too, so both bundles regenerate. No new imports in `worker-runtime.ts`; the grep stays `0` on both. `249`: `maestro-epic` now pulls in `manager-channels.ts` (`fs`/`os`/`path`, and `shellQuote` from `worker-runtime.ts`) through `epics.ts`, for the `open-manager` flag and the `channel-blocked` command; `grep -c "node:sqlite"` stays `0`. `340`: `maestro-report-reconcile` is the nineteenth entry (`listReportReconciles` and `applyReportReconcile` from `report-reconcile.ts`, plus `DEFAULT_REPORT_DEFAULTS_DB_PATH`; `344` adds five more, see the `344` bullet), behind `maestro-report-reconcile.cjs`, which `/maestro-update` drives. It reaches `report-defaults.ts`, so its bundle **requires `node:sqlite`**; the CLI wraps that `require` in a try/catch for an older `node`. `373`: `maestro-stop-instructions` is a new entry (`stop-instructions.ts`: `renderStop`, `stopCommand`, `STOP_NAMES`, `stopShownAt`, `markStopShown`; `fs`/`path` only), copied into projects, so the copied count rises by one. `351`: `maestro-generated-agents` is a new entry (`generated-agents.ts`: `planGeneratedAgents`, `syncGeneratedAgents`, `agentStepDenial`, plus `step-names.ts`, which `config-validate.ts` imports, so `maestro-session` moves too); copied into projects via `STATIC_ASSETS`; `grep -c "node:sqlite"` on the committed `.cjs` stays `0`.

Each `apps/maestro/src/core/plugin-entries/<name>.ts` is a thin re-export naming exactly what the
plugin's scripts need from `src/core`, mapping 1:1 to a `.cjs` in `plugins/maestro/scripts/lib/`.
The list is hard-coded in the `entries` array in `build-plugin-libs.mjs`, so adding an entry means
editing that array as well as creating the file. The constraint an entry inherits: everything it
pulls in must run under bare `node` with no `node_modules` and no Electron. Node built-ins stay
external (`node:fs`, `node:path`, `node:os`, `node:sqlite`, and their bare aliases); anything else
it imports is inlined into the bundle. Reaching into a module that touches Electron, the Agent SDK
or a third-party dependency is how an entry stops being buildable — or worse, builds and fails at
hook time in a project with no dependencies installed.

**Built-ins are allowed, but `node:child_process` is not, in a core module the app's preview path
reaches.** `claims.ts` and everything it imports sit in `claude-preview.ts`'s import graph, and
`test/isolation.test.ts` (a reviewed allow-list of `src/core`/`src/main` files importing
`child_process`) plus `test/core/claude.test.ts`'s "spawns nothing" walk fail the moment one does.
When a hook needs a process spawn (`141`'s macOS `ps` fallback), put the spawn in the hook script
under `plugins/maestro/scripts/` and keep a pure parser in core (`parsePsLine`), or pass the
spawner in as a port. Two reviewed exceptions sit on the isolation allow-list, both in `maestro-epic`
and off the preview path: `epic-boundary.ts` (`158`, read-only `git` calls) and `approval-guard.ts`
(`316`, `spawnSync` of a real shell to expand a script word's glob/brace: argv only, no rc files,
minimal env, 2 s timeout, at most 64 words). Adding a spawn elsewhere means a reviewed allow-list edit.

**Eleven of the nineteen are also COPIED into projects, which widens what a rename breaks (`035`).** A
bundle runs from the marketplace cache _and_, if it is in `install.ts`'s `STATIC_ASSETS`, from
`<project>/.claude/scripts/lib/` — where the copy is a snapshot that only a re-install refreshes.
The copied set is `maestro-session`, `maestro-skill-regions`, `maestro-agent-sync`,
`maestro-report-defaults` and `maestro-handoff-defaults` (since `035`), and — since `063` —
`maestro-workflow-spec`, which backs the `maestro-workflow-spec.cjs` CLI the `create-workflow`/
`update-workflow` skills invoke directly, and — since `084` — `maestro-epic`, behind the
`maestro-epic.cjs` CLI, and — since `089` — `maestro-skill-lists`, and — since `175` — `maestro-worker-runtime` (behind the `maestro-worker-runtime.cjs` CLI), and — since `193` — `maestro-skill-availability` (behind `maestro-task-status.cjs pr-plan`), and — since `340` — `maestro-report-reconcile` (behind `maestro-report-reconcile.cjs`, itself a copied script, in both installers) and — since `373` — `maestro-stop-instructions` (behind `maestro-task-status.cjs stop`) and — since `351` — `maestro-generated-agents` (behind the `maestro-agent-step-guard.js` hook and the render script) (plus the hand-maintained `maestro-tasks.cjs`). So removing
or renaming an export from one of those breaks two populations with different clocks: the cache
re-pulls on a `plugin.json` version bump, the project copies do not move until someone re-installs.
See `installing-maestro`'s manifest sub-concept for the rule the copied list answers to, and why a
lib missing from it fails silently.

**`maestro-agent-sync` must not pull in `node:sqlite`.** It backs **two** callers, both running
under whatever bare `node` is on the session's PATH: `plugins/maestro/scripts/maestro-agent-forks.cjs`
(the user-facing CLI, driven by `/maestro-update`) and `plugins/maestro/scripts/maestro-step0.js`,
the readiness hook, which `require`s `computeAgentSync` out of the bundle directly rather than
spawning the CLI. Its source (`agent-sync.ts`) therefore imports `agent-fork-record.ts` and never
`agent-fork.ts` — the latter reaches three sqlite stores through `copyAgentAttributeRows`, which is
exactly why `031` split the file (see `global-stores`). The check is
`grep -c "node:sqlite" plugins/maestro/scripts/lib/maestro-agent-sync.cjs` → `0`. Nothing fails if
it stops being 0; the script just starts throwing on machines with an older `node`.

**`maestro-session` must not pull in `node:sqlite` either (`033`).** It is the bundle every hook
`require`s **unconditionally**, and it has now absorbed three surfaces on the same "it's `fs`/`path`
only and every hook already requires this bundle" argument:

- `033` — the handoff seed tier (`SEED_HANDOFFS`, `isSeededHandoff`, `isValidHandoffId`), the pure
  route walk (`handoffRoutes`, `routesFrom`, `handoffPairs`) and `resolveHandoff`. `155` added
  `testHintRoutes` and `laterSuccessSteps` to the same walk (`handoff-routes.ts`), and `27e12e8`
  the `blocked` route check (`BLOCKED_LABEL`, `handoff-check.ts`).
- `036` — the agent-channel surface from `handoff-channels.ts` (`channelDir`, `laneFor`,
  `writeStamp`, `readLane`, `retire`, `sweep`, `formatStampedContent`/`parseStampedContent`,
  `CHANNEL_AGE_CAP_MS`) and `ensureSessionRunId`, re-exported here rather than given a 13th bundle;
  `066` added `CLAIM_IDLE_CAP_MS`, the claims subsystem's mtime cap, to the same list.
- `064` — all of `session-paths.ts` (`resolveSessionId`, `isValidSessionId`, `sessionPathsFor`,
  `resolveSessionPaths`, `ensureSessionPaths`, `ensureSessionsRoot`, `listSessionIds`,
  `removeSessionState`, `LEGACY_SESSION_FILES`, `SESSIONS_DIR_NAME`).
- `078` — the channel write guard (`checkChannelWrite`, `isChannelOnlyAgent`, `CHANNEL_ONLY_AGENTS`,
  from `channel-write-guard.ts`, backing `maestro-channel-write-guard.js`) and the transcript
  hand-back parser (`lastHandoffLabel`, `sendMessageHandoff`, from `handoff-label.ts`). Still `fs`/`path`
  only; keep the `node:sqlite` grep at `0`.
- `087` — `handbackHandoff` + `HANDBACK_TOOLS` (`sendMessageHandoff` stays as an alias: the export
  surface only grows), `checkPayload` (`handoff-check.ts`), all of `handoff-payload.ts`
  (`payloadRoutes`, `payloadRequirement`, `payloadWrittenSince`, `runStartedAt`,
  `readProjectHandoff`) and `runtime-version.ts` (`compareRuntimeVersions`, `runtimeNeedsRefresh`).
  The global handoff tier is passed **in** as a reader, so the sqlite bundle stays out; the grep is
  still `0`.
- `130` — the human-review gate (`checkHumanReview`, `currentReviewRound`, `reviewFileName`,
  `isReviewFile`, `HUMAN_REVIEW_LABEL`, from `human-review-gate.ts`, backing
  `maestro-human-review-gate.js`). `132` added `currentReviewStop` and `MANAGER_REVIEW_LABEL` (the
  gate now covers `manager review` too). It imports nothing (the file probe and the manager's name
  are passed in); keep the `node:sqlite` grep at `0`. `tasks.ts` inlines the same `.review(-N).md` pattern to skip review files.
- `080` — the durable run-metrics module (`run-metrics.ts`: `recordSessionRun`, `readMetrics`,
  `renderMetricsDigest`, `compactMetrics`, …) called by both SessionEnd cleanup hooks and by
  `maestro-team-meeting.cjs`. `fs`/`path` only.
- team meetings — all of `meeting-mode.ts` (`readMeeting`, `meetingFor`, `startMeeting`,
  `endMeeting`, `closeMeeting`, `meetingLeftovers`, `meetingNotice`, …) and `unstampedFilesOf`, read
  by the SubagentStart/Stop hooks, the write guard and `maestro-set-session-workflow.cjs`.
- `088` — all of `resume-delivery.ts` (`pendingResumeDeliveries`, `recordResumeDeliveries`,
  `retireResumeDeliveries`, `latestWorkflowHandoff`, `expectedLoopbackPayloads`,
  `missingLoopbackPayload`, `appendHandoffIssue`), read by `maestro-resume-target.cjs` and the
  SubagentStop hook. `fs`/`path` only; the grep is still `0`. `223` adds `fallbackDeliveries` and
  `payloadDeliveredAfter` (see the `223` bullet below).
- `112` — `isGapReport`, `acknowledgeGaps` and `parseGapsHandled` from `handoff-channels.ts`, read
  by the SubagentStart delivery block and the SubagentStop hook. `fs`/`path` only.
- `113` — all of `session-name.ts` (`sessionNameFor`, `entranceRoleFor`, `promptEntranceRole`,
  `noteEntrance`, `titleFor`, `storedName`, `storedSessionName`, `rederiveSessionName`), read by
  `maestro-session-name.js`, `maestro-task-status.cjs claim` and `maestro-epic.cjs`. `fs`/`path`
  only; the grep is still `0`.
- `124` — `awaitHandback`, `hasHandbackCall`, `HANDBACK_WAIT_MS` and `HANDBACK_POLL_MS` from
  `handoff-label.ts`, used by the SubagentStop hook to keep re-reading a transcript that Claude
  Code hasn't finished writing. `fs`-free (the reader and the sleep are passed in); the grep is
  still `0`.
- `141` — all of `session-heartbeat.ts` (`heartbeatVerdict`, `heartbeatTick`, `heartbeatTargets`,
  `heartbeatIntervalMs`, `writeHeartbeatPid`, `isProcessAlive` (re-exported from `runtime-helpers.ts` since `213`),
  `processInfo`, `parsePsLine`, `watchedPid`, `parentProbe`) plus `HEARTBEAT_INTERVAL_MS`/`HEARTBEAT_STALE_MS`/
  `HEARTBEAT_INTERVAL_ENV` and `SESSION_HEARTBEAT_NAME`/`SESSION_HEARTBEAT_PID_NAME`, read by
  `maestro-session-heartbeat.js` and `maestro-task-status.cjs`. `fs`/`path` only (it reads `/proc`,
  never spawns); the grep is still `0`. `maestro-epic` also rebuilt, because `claims.ts` now
  imports `session-heartbeat.ts`.
- `144` — channel scopes from `handoff-channels.ts` (`channelScopeOf`, `channelScopeFromState`,
  `channelRelPath`, `isChannelScope`, `NO_SESSION_SCOPE`, `consumedDir`, `pendingLanes`). Also an
  **arity change**: every lane function (`channelDir`, `laneFor`, `writeStamp`, `readLane`, `retire`,
  `acknowledgeGaps`, `unstampedFilesOf`, `payloadRoutes`, `pendingResumeDeliveries`, `retireResumeDeliveries`,
  `closeMeeting`, `closeOwnerRuns`) now takes a `scope` argument, so every hook calling one changed
  in the same commit. The export-superset test can't catch a stale call shape — only a rebuild plus
  the hook tests can. `fs`/`path` only; the grep is still `0`.
- `160` — all of `interim-stop.ts` (`recordInterimStop`, `clearInterimStop`, `noteDispatch`,
  `settleInterimStops`), read by the SubagentStart/Stop hooks and `maestro-task-status.cjs handoff-issues`.
  It imports only `handoff-check.ts` and types; `isInterimStop`, `landedHandback` and `runProfile` come
  from `handoff-label.ts`, `agentRunStartedAt` from `handoff-payload.ts`. `fs`-free; the grep is still `0`.
- `300` — all of the new `context-budget.ts` (`fitContext`, `contextBudget`, `spillPointer`,
  `HOOK_OUTPUT_CAP`, `CONTEXT_BUDGET`, `CONTEXT_BUDGET_MARGIN`, `CONTEXT_BUDGET_ENV`, `CONTEXT_SEPARATOR`
  and the `ContextPart`/`ContextTier`/`FitResult`/`SpilledPart` types: SubagentStart keeps its
  `additionalContext` under Claude Code's 10,000-character hook-output cap by moving parts to files under
  `<scope>/.context/<agent_id>/`), plus `contextDir` and `channelAbsPath` (`handoff-channels.ts`) and
  `recordPathDeliveries`/`dropPathDeliveries` and the `DeliveryRecord` type (`resume-delivery.ts`: the
  session's `path_deliveries`, channel files a cold start named by path). `maestro-inject-agent-context.js`
  destructures all of them with no guard, and `maestro-subagent-log.js` (SubagentStop) requires
  `dropPathDeliveries`, so a stale bundle leaves the SubagentStart hook calling `undefined`. The new module
  imports only `fs` and `path`; the grep stays `0`.

The argument is sound every time, and it is also how a bundle acquires a sqlite import by accident.
Re-run `grep -c "node:sqlite" plugins/maestro/scripts/lib/maestro-session.cjs` → `0` after any
addition. The sqlite tier is a **separate** bundle, `maestro-handoff-defaults`, which
`readGlobalHandoff` (`src/core/global-handoff.ts`, shipped through `maestro-session`) `require`s inside
a try/catch — the one definition the three hooks that read the global tier share (`152`). On a `node`
older than 22.5 the sqlite `require` fails and the seed still answers. The trap: `handoff-seeds.ts` imports **nothing**,
and adding one store import to it moves 30 protocol bodies (`227` added `scribe/test`, `239` five more) behind a `node` version check without
failing a single test.

**`maestro-workflow-spec` carries no `node:sqlite`-free requirement of its own.** It is `require`d
only by the standalone `maestro-workflow-spec.cjs` CLI, which has no try/catch degrade path at all —
a missing or throwing `require` fails it outright regardless of cause. It happens to pull in no
`node:sqlite` (`workflow-spec.ts` only reaches `config.ts`, `success-path.ts` and `seed.ts`'s layout
helpers), but that is incidental, not an invariant.

**`maestro-team-meeting` is plugin-only.** It holds `team-meeting.ts`'s pure logic (briefs,
proposal schema, conflicts, tally), is `require`d only by `plugins/maestro/scripts/maestro-team-meeting.cjs`,
and is **not** copied into projects. The meeting flag the hooks read is not in it; that lives in
`maestro-session`.

**`maestro-agent-fork` and `maestro-rule-move` are plugin-only too (`081`).** Each is `require`d by
exactly one plugin script, `maestro-agent-fork.cjs` and `maestro-rules.cjs`, run from the plugin and
never copied into a project (`maestro-agent-forks.cjs` is the copied one, which is why `fork` is not a
subcommand of it). **`maestro-agent-fork` DOES contain `node:sqlite`** (`forkAgent`'s
`copyAgentAttributeRows`), so its script requires it lazily and turns a failed require into a refusal;
it must never be imported by `maestro-session` or `maestro-agent-sync`. `maestro-rule-move` has none.
The owner-run marker (`startOwnerRuns`, `ownerRunFor`, `closeOwnerRuns`, ...) lives in
`maestro-session`, from `meeting-mode.ts`, and stays `fs`/`path` only.

**`maestro-tasks.cjs` is not generated.** It has no entry in `plugin-entries/` and is hand-maintained
alongside `src/core/tasks.ts`, kept in sync so a task close from the UI and one from the orchestrator
cannot disagree about which tasks are ready. Editing `tasks.ts` alone is not enough.

- `368`: the pure compose-services code (`worker-services-config.ts`), the image record (`worker-image-record.ts`) and prune planning (`worker-prune-plan.ts`) moved out of `worker-runtime.ts`. `maestro-worker-runtime` and `maestro-epic` re-export the same names from the new modules; no export was renamed.

- `374`: `maestro-stop-instructions` also carries `runtime-instructions.ts` (`RUNTIME_PARTS`, `isRuntimePart`, `renderRuntime`, `runtimeCommand`, behind `maestro-task-status.cjs runtime`). The entry re-exports them; the module imports nothing, so the grep stays `0`. `maestro-epic` regenerates too (`epics.ts`: the `worker runtime:` line in `show` and `reports`, the `workerRuntime` view fields).

- `385`: the new `merge-turn-files.ts` (`fs`/`path`, `descriptor-check.ts` and `merge-trust.ts` only; never imports `epics.ts`) is imported by `epics.ts`, so it rides `maestro-epic`, `maestro-worker-runtime` and `maestro-stop-instructions` (which carries part of `epics.ts`), and `descriptor-check.ts` now rides those three too. `maestro-epic` adds `testRecordGoesToFile` (`epics.ts`): `maestro-task-status.cjs tested` calls `lib.testRecordGoesToFile` with no guard, so a stale epic bundle fails `tested` with a `TypeError`. `maestro-worker-runtime` adds `ensureScopeTurnDirs`, which the launcher calls as `rt.ensureScopeTurnDirs` with no guard right after `rt.stampSharedFiles`, so the `216` test covers it and a stale bundle fails the launch. `mergeTurnOf`, `recordTestRecord`, `readTestRecord`, `claimMergeTurn` and `releaseMergeTurn` keep their names and arity but now read or write the turn and `.tested/` files, so only a rebuild carries that. No new built-ins; the grep stays `0`.

## After rebuilding: refresh the `.claude/scripts/lib` mirrors and run the parity test (`082`)

This repo's own `.claude/scripts/lib/*.cjs` are **tracked copies** of the plugin libs listed in
`install.ts`'s `STATIC_ASSETS` (the repo is a Maestro project too). `build:plugin-libs` writes only
`plugins/maestro/scripts/lib/`, so a rebuild leaves the mirrors stale and `parity.test.ts`'s
"plugin-lib project mirror parity (066)" fails. After every rebuild:

1. **`pnpm refresh:runtime`** (`scripts/refresh-runtime.mjs`) — one idempotent command that rebuilds
   the libs, runs `maestro-install.js .` (copies every `runtimeAssets()` file over its
   `.claude/scripts/` mirror, re-syncs the STEPS/PRINCIPLES regions of the rendered
   `.claude/skills/maestro/SKILL.md`, merges the hook registrations into `.claude/settings.json`,
   and (`171`) syncs `.claude/handoffs/` and `.claude/reports/` with `--checkout-seeds`, from this
   checkout's own seeds and never the shared `~/.claude` stores) and then re-renders the HANDOFFS list. A sandboxed agent cannot write those paths, so it hands the
   user exactly `! pnpm refresh:runtime` instead of hand-built `cp` lines;
2. `pnpm --filter maestro exec vitest run test/core/parity.test.ts`, before handing off.

**`maestro-render-orchestrator.cjs` alone does NOT refresh STEPS.** It rewrites only the HANDOFFS
table; STEPS comes from the template via `maestro-install.js`. Giving the user the render script as
the re-sync step cost task 132 a second round-trip. `parity.test.ts` fails with a message naming
`pnpm refresh:runtime` for a stale mirror, a stale bundle or a stale STEPS region.

Since `087` that test covers **every** `.claude/scripts/` asset in `runtimeAssets()` — hand-written
scripts and hook scripts (with the `.js` → `.cjs` rename) as well as libs — via
`test/helpers/mirror-parity.ts` (`staleMirrors`, `describeStale`). A stale or missing mirror fails
and the message names `pnpm refresh:runtime` as the fix. Task 084's stale
`maestro-epic.cjs` passed the old lib-only check.

**Decision (`082`): the mirrors stay tracked.** Untracking them would leave a fresh clone without a
working runtime for the repo's own hooks. The cost is a guaranteed merge conflict whenever two task
branches both rebuild a lib; `maestro-task-status.cjs merge` therefore detects "every conflicting
file is a generated lib or its mirror" and prints the resolution: resolve `src/core` first, rebuild,
copy over the mirrors, run the parity test, commit, merge again. Never hand-merge bundle text.

**Worktree path comments.** The bundle's `// <path>` comments must not depend on where the checkout
lives. A worktree's `node_modules/@repo/*` is a symlink into the main checkout, which used to stamp
`// ../../../maestro/packages/...` and fail the freshness check; `build-plugin-libs.mjs` now aliases
`@repo/claude-fs` to this checkout's own `packages/` source. A new workspace import in a bundled
module needs an alias there too.

`maestro-session` also carries `retireScope` and `recordActiveTask` (`handoff-channels.ts`, `147`;
`maestro-task-status.cjs claim` and `maestro-set-session-workflow.cjs --task` require them) and
`checkWorktreeWrite` (`worktree-write-guard.ts`, now taking `channelScope`), which backs the
worktree branch of `maestro-channel-write-guard.js` (a `HOOK_SCRIPTS` entry since `121`, so a copy
lives at `.claude/scripts/maestro-channel-write-guard.cjs` and `parity.test.ts` checks it), and the worktree helpers from `worktree.ts`
(`mainCheckoutRoot`, `isLinkedWorktree`, `worktreeBranchFor`, `freeformBranchFor`, …) — all still
`fs`/`path` only.

`163` adds to `maestro-session`: `channelPathFor` (`handoff-channels.ts`, pure: reads only
`worktree.main_root`) and the footprint helpers from `worktree-footprint.ts` (`ignoredOnlyInWorktree`,
`formatIgnoredNotice`, `provisionExcludedDirs`, `formatExcludedProvision`, and the `GitRunner` type).
The module cannot spawn git itself (a core module on the app's preview path may not import
`child_process`), so the git runner is injected and the CLI owns the spawn. `grep -c "node:sqlite"` on
the committed `maestro-session.cjs` is still 0.

`173` adds to `maestro-session`: the merge helpers from `landing-guards.ts` (`gitTopLevel`,
`trackerRelPath`, `locallyModifiedPaths`, `compareWithBranch`, `overwrittenByMerge`, `parseOverwriteError`,
`formatOverwriteRefusal`, `parseTracker`, `mergeTaskTrackers`, `trackerMarksDone`), plus `channelPathFor`,
`agentRunStartedAt`, and `landedHandback`/`isInterimStop` (`160`, from `handoff-label.ts`). The git runner
is still injected. **Trap:** `landing-guards.ts` has two path bases, repo paths (relative to the git top
level, forward slashes, `diff.relative=false`) and project paths, and only `projectPrefixFor` converts one
into the other. Joining a repo path onto a project that sits below the top level checks a path that does
not exist and passes. Still `fs`/`path` only; the grep stays `0`.

`182` adds `originHeadUnsetMessage` (`landing-guards.ts`) to `maestro-session`, and changes what
`defaultBranch` returns without changing its signature: `origin/HEAD` only, else `null`, with no
fallback to a local `main` or `master`. Same name, same arity, different answer, so the export-superset
test passes either way; `maestro-session` and `maestro-epic` (whose `checkReportCommit` refuses on a
`null` default) must both be rebuilt, or a hook keeps landing on the old fallback. Still `fs`/`path`
only; the grep stays `0`.

`183` changes what `lastHandoffLabel` (`handoff-label.ts`, in `maestro-session`) returns without changing
its signature: the label is read through the new `normalizeHandoffLabel`, which strips surrounding quotes
and trailing `. , ; : !`. Same name, same arity, a different answer for `"success"` or `success.`, so only a
rebuild carries it to the hooks. `fs`/`path`-free; the grep stays `0`. `357` does the same again (see the
`357` bullet below).
`190` adds `gate-project.ts` to `maestro-session` (`projectRootCandidates`, `hasMaestroProject`,
`checkoutRootOf`, `enclosingProjectRoot`, `locateSessions`), and `human-review-gate.ts` adds
`isInMaestroRun`, `cannotTellReason` and `ReviewGateState`; `session-name.ts` and `hook-arbitration.ts`
import the walk from `gate-project.ts`. Both are the shared source of truth, so editing either file
without a rebuild leaves the hooks on the old walk. `fs`/`path`-only; the grep stays `0`.
`202` adds two more to `maestro-session`: `hookProjectDir` (`gate-project.ts`, the hooks' project root
from a subfolder session) and `logChannelWriteAttempt`/`channelWriteLogPath` (`channel-write-log.ts`, the
write guard's attempt log at `.claude/logs/channel-write-guard.jsonl` in the main checkout). The new module
imports only `fs`, `path` and `worktree.ts`; the grep stays `0`.

`187`–`194` add the following. The new modules import only `fs`/`path`/`crypto` and each other's
`src/core` neighbours, and the `node:sqlite` grep stays `0` on `maestro-session`, `maestro-epic` and
`maestro-worker-runtime`.

- `188`: `maestro-session` adds `worktreeHolders` and `adoptionVerdict` (`worktree-adoption.ts`; the
  caller runs git). `maestro-worker-runtime` adds the worker-transcript helpers behind `--resume`.
- `191`: `shared-stamp.ts` is imported by `epics.ts` and `tasks.ts` (and, `308`, `agent-fork-record.ts`, so `maestro-agent-fork.cjs` carries it), and `maestro-worker-runtime`
  exports `stampSharedFiles`, `installRefGuard`, `refGuardScript` and `WORKER_BRANCH_ENV`.
- `192`: `maestro-session` adds the `landing.ts` and `landing-user-files.ts` helpers and
  `projectPrefixFor`; `landing-record.ts` is imported by `epics.ts`, `landing-guards.ts` and
  `tasks.ts`.
- `193`: `landing-pr.ts` (`planPrLanding`: the PR skill's availability and the base branch from
  `defaultBranch`; the git runner and the `whyUnavailable` verdict are injected) rides the
  `maestro-skill-availability` bundle, which is why that bundle is now a copied asset. A new
  `skill-lists.ts` export (`prSkill`) reaches both `maestro-skill-lists` and `maestro-seed`.
- `194`: `maestro-epic` adds the approval-routing exports and `approvalGuardHit`/`approvalGuardReason`
  (`approval-guard.ts`, with `shell-commands.ts`), which `maestro-approval-guard.js` requires from the
  epic bundle; `maestro-worker-runtime` adds `resolveApprovalsInManager`. `221`: `maestro-epic` adds `worker-delivery.ts` (`deliverToWorker`, `deliveryReport`, `managerMessageLine`, `verdictMessage`, `mergeOutcomeMessage`, `herdrPaneRunner`), `isMergeRequestReport` from `landing-guards.ts`, `acknowledgeMergeRequestReports`, `watchEndLine`, `waitingInboxCount` and `parseEscalationAnswers`; the bundle's built-ins are unchanged and `grep -c "node:sqlite"` stays `0`.
- `187`: `maestro-epic` adds `landingStops`; `repl-code.ts` is imported by both `approval-guard.ts`
  and `channel-write-guard.ts`, so an edit there reaches `maestro-epic` and `maestro-session`.
  `maestro-worker-runtime` adds `resolveWorkerCodeMode`, `resolveCodeModeModel` and `CODE_MODE_ENV`.
- `198`: `maestro-session` adds `resolveHandoffRoute` and `resolvedEdgeLabel` from `handoff-route.ts` (pure;
  imports only `handoff-label.ts`). `handoff-check.ts` and the loop-back payload expectation both call it, so an
  edit to `handoff-route.ts` reaches `maestro-session` and needs the build.
- `209`: `maestro-session` adds `BOOKKEEPING_DIRS`, `isBookkeepingPath`, `bookkeepingChanges` and
  `bookkeepingSubject` (`landing-guards.ts`; what `merge` commits first: `status.json`,
  `.claude/epics/**`, `scribe-output/**`, and since `212` a task's `.review(-N).md` briefs) and all of
  `rebase-guard.ts` (`pathsRebaseRewrites`,
  `checkRebaseWritable`, `snapshotForRebase`, `restoreAfterFailedRebase`, plus the `RebaseSnapshot`,
  `RebaseRestore` and `RebaseWriteCheck` types), which `rebase` uses to check writability first and
  undo a failed start. The git runner is injected; `fs`/`path` only, the grep stays `0`. A script the
  skill runs only as `${CLAUDE_PLUGIN_ROOT}/scripts/…` (`maestro-write-tasks.cjs`) is deliberately
  absent from `STATIC_ASSETS`: no project copy exists, so there is no mirror for parity to compare.
- `212`: `maestro-session` adds `planMerge`, `formatMergePlan` and `mergeStashName` (`landing-plan.ts`, a new
  module: the read-only `merge-plan` report; it imports only `fs`, `path` and `landing-guards.ts`, and both
  git runners are injected), `commitLandingRecord`, `landingRecordLine` and `landingRecordSubject`
  (`landing.ts`: the landing record's own commit) and `summarizeVerifyOutput` (`verify-command.ts`).
  `maestro-task-status.cjs` destructures all of them except `mergeStashName`. `maestro-epic` re-exports
  `commitLandingRecord` and `landingRecordLine`, so an edit to `landing.ts` now regenerates **both** bundles;
  `maestro-epic.cjs finish-worker` calls them with no guard, after the worker is already recorded finished,
  so a stale bundle fails the command late. Also an **arity change**: `formatOverwriteRefusal` takes a fourth
  argument, `planCommand`, which an old caller would print as `undefined`. The grep stays `0` on both.
- `210`: `maestro-epic` adds `recordEpicBase` (`epic-boundary.ts`: records the main checkout's HEAD as
  the epic's base the first time one of its tasks is claimed, never moving a recorded base). Only
  `maestro-task-status.cjs claim` requires it, lazily and inside a try/catch, so an older epic bundle
  without the export leaves the base unrecorded instead of failing the claim. The end boundary now
  scopes from each task's landing commit, all inside `epic-boundary.ts`, so no other export changed.
  The grep stays `0`.
- `223`: `maestro-session` adds `fallbackDeliveries` and `payloadDeliveredAfter` (`resume-delivery.ts`).
  The orchestrator's own fallback payload carries no run stamp, so `pendingResumeDeliveries` never lists
  it. `maestro-resume-target.cjs` adds `fallbackDeliveries` to the deliveries it counts, and
  `maestro-post-mortem.js` uses `payloadDeliveredAfter`, so a payload the fallback delivered is not
  reported as missing. The same task grew `repl-code.ts` (the channel-only Code Mode guard, read by
  `channel-write-guard.ts`), so `maestro-epic` and `maestro-session` both regenerated, as `187` predicts.
  `repl-code.ts` still imports nothing; the grep stays `0` on both bundles.
- `233`: `maestro-worker-runtime` adds `secretFileDenyRules` and `SECRET_FILE_PATTERNS` (`worker-runtime.ts`:
  the `Read(...)`/`Edit(...)` deny rules a Docker worker's managed settings carry for `.env*` and the common
  secret files). No new imports; the grep stays `0`. The hook half, `maestro-secret-guard.js`, is
  self-contained and requires no bundle, so editing its patterns does not need a rebuild, but its list and
  `SECRET_FILE_PATTERNS` must be kept in step by hand.
- `246`: `maestro-epic` adds `newInboxViews` and `waitingInboxViews` (`epics.ts`: the inbox entries still
  waiting for an epic's manager, with their file paths). Their caller is `maestro-epic-channel.cjs`, the
  doorbell MCP server started from the plugin's `.mcp.json` as `${CLAUDE_PLUGIN_ROOT}/scripts/…`. It
  requires `./lib/maestro-epic.cjs` from the plugin, is not in `STATIC_ASSETS`, and so has no project
  mirror. No new imports; the grep stays `0`.
- `237`: `maestro-epic` adds `containerProtections` and `textChecksNote` (`approval-guard.ts`: whether the
  container's own protections hold, judged from what the process can do (the approvals folder refuses
  writes, the signing key is unreadable) and never from an environment variable, and the sentence a
  text-check refusal carries naming which check failed). `maestro-approval-guard.js` requires both from the epic bundle, so an edit to how the
  guard credits the container needs the rebuild. `approval-guard.ts` gained no imports; the grep stays `0`.
- `241`: `maestro-epic` adds `renamedManagerHint` (`approval-guard.ts`, with its `HintEpic` type: the line an
  `approve`/`approval-escalate` refusal carries for a session that is not the epic's recorded manager,
  naming both names and telling it to ask the user before `set-manager`; empty for a recorded worker or a
  session with no stored name). `maestro-approval-guard.js` calls it as `epics.renamedManagerHint`, so the
  hint reaches the hook only after a rebuild. `approval-guard.ts` gained no imports; the grep stays `0`.
- `249`/`250`: `maestro-epic` re-exports the blocked-channels record from `manager-channels.ts`
  (`recordChannelsBlocked`, `clearChannelsBlocked`, `readChannelsBlocked`, `CHANNELS_BLOCKED_FILE`;
  `maestro-epic.cjs channel-blocked` writes it, and the app reads it for the `/maestro` page's warning), the
  worker-question flow from `epics.ts` (`writeQuestion`, `recordAnswer`, `questionStatus`,
  `questionsGoToManager`, `questionDeliveryWords`) with `answerMessage` from `worker-delivery.ts`, and
  `250`'s gate rule (`checkWorkerQuestion`, `workerQuestionRefusal`, from `worker-question-gate.ts`).
  `maestro-worker-question-gate.js` and `maestro-manager-question-gate.js` each require both `maestro-session` and `maestro-epic`, so an edit to the
  gate's rule needs the rebuild. The grep stays `0`.
- `258`: `maestro-session` adds `lockHolder` (`landing.ts`: parses code-graph's JSON skills-update lock
  into `KIND, pid PID, started …, concepts: …`, or `""` for a bare-token, missing or malformed lock).
  `waitForLocks` already calls it inside the bundle, so the merge-lock wait names the holder after a
  rebuild even without the export; no plugin script or test requires the export yet. `landing.ts` gained no
  imports; the grep stays `0`.
- `244`: `maestro-session` adds `isIgnoredFile`, `provisionIgnoredTask` and `formatIgnoredTaskProvision`
  (`worktree-footprint.ts`: in a project installed in ignored mode, copies the git-ignored task file and the
  `.claude` runtime files a worker's session needs into its new worktree; the git runner is injected).
  `maestro-task-status.cjs` requires all three, so an edit to what gets copied needs the rebuild. The grep
  stays `0`.
- `263`: `maestro-worker-runtime` adds `PRUNE_REPORT_MARKER` and `dockerDataDirCandidates`
  (`worker-prune.ts`), plus the `PruneReport` and `HostFree` types. The launcher calls both as `rt.<name>`
  (`prune --build-cache --json` prints the report as one `MAESTRO_PRUNE_REPORT <json>` line; the host
  free-space probe walks the candidate Docker data folders), so the `216` test covers them. The report
  types live in `types.ts` (re-exported from `contracts.ts`) so the renderer-safe `shared/ipc.ts` can name
  them; `worker-prune.ts` imports them as types only and reaches `worker-runtime.ts` and (`368`) `worker-prune-plan.ts`, so the grep
  stays `0`.
- `264`: `maestro-worker-runtime` adds `CODE_MODE_FILE`, `saveConversationCodeMode`,
  `readConversationCodeMode` and `resolveResumeCodeMode` (`worker-runtime.ts`: a fresh launch writes the
  Code Mode into the worker's kept transcript folder as `maestro-code-mode`, and a `--resume` prefers that
  file, then the epic's worker record, then `maestro.json`). The launcher calls the three functions as
  `rt.<name>`, so the `216` test covers them. No new imports; the grep stays `0`.
- `265`: `maestro-session` adds `provisionWorktreeInclude` and `formatWorktreeInclude`
  (`worktree-footprint.ts`: copy the git-ignored paths the main checkout's `.worktreeinclude` lists into a
  new task worktree, merging `.claude/settings.local.json` instead of overwriting it; git itself matches the
  list, through the injected runner). `maestro-task-status.cjs` requires both on both worktree-creating
  paths, so an edit to what gets copied needs the rebuild. No new imports; the grep stays `0`.
- `238`: `maestro-epic` adds `activeWorkerOfTask` and `launchPane` (`epics.ts`) and
  `mergeOutcomeNotifiesWorker` (`worker-delivery.ts`). Three plugin scripts call them through the epic
  bundle: `maestro-task-status.cjs merge` (`activeWorkerOfTask`, required lazily in a try/catch, so an
  older bundle without it reads as "no worker" and the worktree is removed as before;
  `mergeOutcomeNotifiesWorker` is called without a guard, but inside the merge-outcome try/catch, so a
  missing export means no message rather than a failed merge), and `maestro-worker-runtime.cjs run`
  (`epics.launchPane`, called while it records the worker inside a best-effort try/catch, so with a
  missing export the launch-time record is skipped and only the manager's later `add-worker` records it).
  No new imports; the grep stays `0`.
- `281`: `maestro-session` adds `brokenRegistrations` and `formatBrokenRegistration` (`worktree.ts`: task
  folders whose `.git` file names a deleted `.git/worktrees/<name>`, and the report with its recovery
  commands). `maestro-task-status.cjs` destructures both from the bundle and calls them inside
  `reportBrokenRegistrations`'s try/catch, so a stale bundle drops the report silently instead of failing
  `sync` or `worktree`. `epics.ts` imports them too (`readyTasks`' `brokenWorktrees`), so `maestro-epic`
  regenerates with the same edit. `maestro-worker-runtime` adds `worktreeAdminDir` (`worker-runtime.ts`),
  which the launcher calls as `rt.worktreeAdminDir`, so the `216` test covers it. No new imports; the grep
  stays `0`.
- `283`: `maestro-worker-runtime` adds `hostStatusLine` (`worker-status-line.ts`: the host user's `statusLine` for a Docker worker's launch-time settings). The launcher calls it as `rt.hostStatusLine`. `hostHomePathsIn` stays internal to the lib. The module imports only `node:fs` and `node:path`, which the bundle already required (the renumbered `import_node_fs*` and `import_node_path*` lines are not new), and the grep stays `0`.

- `282`: `maestro-epic` adds `removeLandedTaskModules` (`epics.ts`), which `maestro-task-status.cjs` calls after a clean-up inside a try/catch. `maestro-worker-runtime` adds `recordWorkerModulesTask`, which the launcher calls as `rt.recordWorkerModulesTask` inside a try/catch. No new imports; the grep stays `0`.
- `256`: `maestro-worker-runtime` adds `SHARED_WRITABLE_DIRS` and `WORKER_WORKTREE_ENV` (`worker-runtime.ts`:
  the `.claude` shared-record folders a Docker worker's read-only main-checkout mount lays back writable, and
  `MAESTRO_WORKER_WORKTREE`, which the launcher sets to the worker's own worktree). The launcher calls
  `rt.SHARED_WRITABLE_DIRS` to pre-create missing folders before mounting them, so the `216` test covers it.
  The hook `maestro-inject-agent-context.js` requires no bundle: it spells the env name and the folder list
  literally, so both must be kept in step with `worker-runtime.ts` by hand. No new imports; the grep stays `0`.
- `288`: `maestro-epic` re-exports the new `merge-trust.ts` (launch records, `planTrust`,
  `classifyHostRun`, `decideFailure` and the rest) and adds the merge-turn, test-record and red-suite
  functions from `epics.ts`. `manager-approval.ts` imports `classifyHostRun`, so an edit to
  `merge-trust.ts` also reaches `maestro-worker-runtime`. `maestro-task-status.cjs` calls them through a
  lazy `require` of the epic bundle (`epicLibFor288`; a runtime it cannot read is `unreadable`, never
  taken for a host one), and `maestro-worker-runtime.cjs run` calls `writeLaunchRecord` from the epic
  bundle, not `rt`, so the `216` test does not cover it; a failed write starts no worker.
  `merge-trust.ts` imports only `fs` and `path`.
- `297`: `maestro-epic` re-exports `judgeHandedMerge`, `handedMergeCommand` and `mergeTurnSteps` from the new `merge-turn-gate.ts`
  (`fs`/`path` and `worktree.ts` only), plus `mainCheckoutRoot`, `worktreePathFor` and
  `staleEpicStateMessage` (`epics.ts`). The approval guard hook, `merge-turn` and `tested` call them. The hook keeps the merge stop when
  an older bundle has no `judgeHandedMerge`.
- `315`: `maestro-epic` adds `isHostTaskWorker` (`epics.ts`: a recorded, unfinished host worker, which now
  takes the merge turn as a Docker worker does instead of a host rebase). Three hand-written scripts call it
  behind a `typeof … === "function"` check: `maestro-approval-guard.js`, `maestro-epic.cjs` and
  `maestro-task-status.cjs`. A stale bundle without the export therefore reads every task as "not a host
  worker" and silently keeps the pre-`315` host rebase steps; only a rebuild carries the merge turn to host
  workers. No new imports; the grep stays `0`.
- `294`: `maestro-session` adds `channelRootRef` (`handoff-channels.ts`, which now imports
  `mainCheckoutRoot` from `worktree.ts`: lanes resolve to the main checkout). Three scripts destructure it,
  and a stale bundle hurts each differently: `maestro-channel-write-guard.js` calls it inside the fail-open
  try, so the worktree write check is silently off; `maestro-inject-agent-context.js` calls it with no
  guard, so the hook throws and the agent gets no context. `maestro-resume-target.cjs` is the third.
  `MAIN_CHECKOUT_SHARED_DIRS` (`worktree-write-guard.ts`) lists the same folders as
  `SHARED_WRITABLE_DIRS` (seven since `235` added `managed-tasks`), duplicated on purpose so
  `worker-runtime.ts` stays out of this bundle; `host-worker-main-channels-294.test.ts` keeps the two
  equal. The grep stays `0`.
- `275`: `maestro-session` adds all of the new `handback-gate.ts` (`judgeHandback`, `acceptedLabels`,
  `handbackRefusalReason`, `refusedThisRun`, `recordHandbackRefusal`, `clearHandbackRefusal`,
  `refusedHandbackIds`, `DELIBERATELY_UNROUTED`, `HANDBACK_REFUSAL_MARKER`) plus `isHandbackCall`
  (`handoff-label.ts`), backing the new `maestro-handback-gate.js` (PreToolUse on
  `SubagentHandback|SendMessage`). Pure: the refusal record is passed in and returned, never read from
  disk, and `handback-gate.ts` imports only `handoff-check.ts`, `handoff-label.ts` and `success-path.ts`.
  The grep stays `0`.
- `280`: `maestro-epic` adds `closeWorkerPane` and `closeReport` (`worker-delivery.ts`), called by
  `maestro-epic.cjs close-worker` to close a merged Docker worker's recorded herdr pane. No new imports;
  the grep stays `0`.
- `303`: `maestro-epic` adds `epicOfTaskStrict` (`epics.ts`, over `readTaskTrackerStrict` in `tasks.ts`: a
  missing or unparseable tracker, or a task it does not list, is an error instead of "no epic").
  `maestro-epic.cjs of` calls it as `epics.epicOfTaskStrict` with no guard, so a stale bundle fails `of`
  with a `TypeError`. The lenient `epicOfTask` stays exported and unchanged for every other caller. No new
  imports; the grep stays `0`.
- `310`: `maestro-session` adds `linkOnTheWay`, `plantedLinkAt`, `isLinkRefusal`, `writeFileNoFollow`,
  `copyFileNoFollow` and `readFileNoFollow` (`worktree-footprint.ts`: the no-follow writes, pinned to a folder
  descriptor, that the unsandboxed host prepare uses inside a worker-writable worktree; see `guard-design`).
  `maestro-task-status.cjs` destructures them with no guard, so a stale bundle gives `undefined` and fails
  with a `TypeError` at the first call. The provisioners' results gain an optional `refused` list (a
  stale bundle simply never reports one). Only `fs`/`path`; the grep stays `0`.
- `284`: `maestro-session` adds `runProjectCommand`, `tearDownWorktree`, `trustedTeardownCommand`, `teardownConfigRef`, `afterFailedRemoval` and the `TeardownOutcome` type (`worktree-teardown.ts`), and `teardownRunFiles` (`teardown-run-files.ts`). `maestro-task-status.cjs` destructures them with no guard, and `maestro-epic.cjs` all but `teardownRunFiles`, so a stale bundle fails at the first teardown call with a `TypeError`. `trustedTeardownCommand` runs on every merge, even with no teardown set, so a stale bundle breaks every merge. `teardown-run-files.ts` brings `shell-commands.ts` into the bundle, a new module import (the first). `landing.ts` gains `worktreeTeardown` on `LandingSettings`. Otherwise no new module imports beyond `landing-guards.ts` and `landing.ts`; the grep stays `0`.
- `316`: `maestro-session` adds `writeAtomic` (`runtime-helpers.ts`, already inside the bundle), for the
  hand-written hooks. `maestro-validate-tasks.js` (PostToolUse on `TaskCreate`) destructures it with no guard
  and writes its `tasks.json` tracker through it, so a stale bundle leaves it `undefined` and the hook throws
  at the first write. The same task's `approval-guard.ts` and `shell-commands.ts` edits regenerate
  `maestro-epic`; `approval-guard.ts` now imports `node:child_process` (see the isolation exception above), a
  built-in `maestro-epic` already required. The grep stays `0` on both.
- `289`: two bundles grow. `maestro-session` adds `gateProjectConfig` and the `GateConfig` type
  (`gate-project.ts`, already in the bundle, which now also imports `gitdirOf` from `runtime-helpers.ts`):
  the one config read the approval guard, the human-review gate and the worker-question gate trust (main's
  `maestro.json` for a confirmed worktree, `{ refused }` otherwise; see `maestro-architecture`'s "Things that
  bite"). All three hooks call `lib.gateProjectConfig` with no `typeof` check, so a stale bundle fails each
  gate at the call. `maestro-skill-availability` adds all of the new `protected-plugin.ts` (`node:fs`,
  `node:os`, `node:path`, plus `skill-availability.ts` and `user-settings-files.ts`): the sandbox-excluded
  commands and the protected installed plugin copy they run from (`EXCLUDED_IDS`, `excludedCommands`,
  `protectedPluginCopy`, `protectedCommandFor`, `hardenExcludedRun`, `applyExcludedRun`, the pinned-git
  helpers `pinGitSpawns`/`planGitSpawn`/`safeGitEnv`/`pinnedGitEnv`, `workerWritableRoots`, … and their
  types). `maestro-sandbox-allow.cjs` and every excluded script (`maestro-task-status`, `-epic`,
  `-agent-forks`, `-render-orchestrator`) load it from their own folder; it is a copied asset, so a rename
  also breaks project copies until a re-install. The grep stays `0` on both.
- `290`: three bundles grow (Maestro's hooks run only from files a sandboxed session cannot replace; the
  rules are in `installing-maestro` and `workers-and-landing`'s container sub-concept).
  `maestro-skill-availability` adds all of the new `hook-delivery.ts` (`hookDelivery`, `undeliveredHooks`,
  `removeMaestroHooks`, `registersMaestroHooks`, `linkedWorktrees`, `oldFormWorktrees`, the `HookDelivery`
  type). `maestro-install.js` requires them with no guard, so a stale bundle fails the install. The module
  brings `hook-arbitration.ts`, `hook-registrations.ts`, `protected-plugin.ts` and `worktree-list.ts` into
  the bundle; **`worktree-list.ts` imports `node:child_process`** (`execFileSync` of a read-only
  `git worktree list`, on the isolation allow-list since `075`), so this bundle now requires that built-in.
  `maestro-session` adds `containerRunsProjectHooks` (`hook-arbitration.ts`: `MAESTRO_WORKER_HOOKS=project`
  makes the plugin copies stand down, called inside `pluginCopyStandsDown`; the three deny-only guards never call it, `406`) and `pluginBehindWarning`
  (`runtime-version.ts`), which `maestro-session-heartbeat.js` destructures with no guard.
  `maestro-worker-runtime` adds `containerSettingsCopy` and `containerProjectHooks` (`worker-runtime.ts`,
  which now imports `hook-arbitration.ts` and `hook-registrations.ts`); the launcher calls
  `rt.containerSettingsCopy`, so the `216` test covers it, and `containerSettingsOverride` gained an optional
  third argument (old callers unchanged). The grep stays `0` on all three.
- `285`: `maestro-worker-runtime` adds `CONTAINER_CREDENTIALS_DIR`, `CREDENTIALS_DIR_ENV`,
  `CREDENTIALS_DIR_PATTERNS`, `checkWorkerSecrets`, `parseWorkerSecrets`, `checkEnvFileText`,
  `launcherEnvNames`, `reservedEnvReason` and `protectedPathReason` (`worker-runtime.ts`: a Docker worker's
  env file and read-only credentials folder, see `workers-and-landing`). The launcher calls
  `rt.checkWorkerSecrets` before docker is touched, so the `216` test covers it. `secretFileDenyRules` now
  also carries the `CREDENTIALS_DIR_PATTERNS`. `maestro-epic` regenerates too, since it carries
  `worker-runtime.ts`. `maestro-secret-guard.js` requires no bundle and spells the credentials path by hand,
  so it must be kept in step with `CONTAINER_CREDENTIALS_DIR`. No new imports; the grep stays `0`.
- `286`: `maestro-worker-runtime` adds `checkDockerfileFragment` and `readDockerfileFragment`
  (`worker-runtime.ts`: the `worker_image.dockerfile` fragment's checker and its reader from the main
  checkout). The launcher does not call either as `rt.<name>`: it reaches them through `gatherImageSpec`
  (which reads the fragment) and `dockerfileFor` (which re-checks it), so the `216` test does not cover
  them. `parseWorkerImage` gained the `dockerfile` key with the same name and arity: a stale bundle refuses
  a project that sets it as an unknown `worker_image` key, so only a rebuild carries it.
  `maestro-epic` and `maestro-rule-move` regenerate too (`worker-runtime.ts` and the `config.ts` change). The
  app-only `workerImageView`/`workerImageSave` are not exported from the entry. No new imports; the grep
  stays `0`.
- `287`: the new `worker-services.ts` (a Docker worker's compose services; it imports only
  `worker-services-config.ts` (`368`), `worker-runtime.ts` and a type from `worker-prune.ts`, and the docker runner is injected) rides two
  bundles. `maestro-worker-runtime` adds `parseWorkerServices` and `servicesProjectName` (`worker-services-config.ts`, `368`)
  and `startWorkerServices`, `stopWorkerServices`, `pruneWorkerServices` and `runStepsHoldingServices`; the
  launcher calls all of them as `rt.<name>` (start on launch and resume, stop on a normal exit, prune), so the
  `216` test covers them. `maestro-epic` adds `parseWorkerServices`, `servicesProjectName`,
  `removeWorkerServices` and `formatServicesRemoval`: `maestro-epic.cjs finish-worker` calls them for a
  recorded Docker worker with no guard, so a stale epic bundle fails `finish-worker` with a `TypeError`.
  `maestro-rule-move` regenerates too (the `worker-services` arm of `mergeSlice` in `config.ts`). No new
  built-ins; the grep stays `0`.
- `279`: `maestro-worker-runtime` adds `isBuiltinPlugin` and `parseWorkerSkipPlugins` (`worker-runtime.ts`:
  the plugins the worker image leaves out). The launcher does not call either as `rt.<name>`: it passes the
  raw `worker_skip_plugins` value to `gatherImageSpec`, which validates and applies it, so the `216` test
  does not cover them. `gatherImageSpec` kept its name and arity: a stale bundle ignores
  `worker_skip_plugins` with no error, so only a rebuild carries it. `maestro-epic` and `maestro-rule-move`
  regenerate too (the `worker-skip-plugins` arm of `mergeSlice` in `config.ts`). No new imports; the grep
  stays `0`.
- `339`: three bundles grow for the pinned image build, prune and `finish-worker`. `maestro-worker-runtime`
  adds `cacheMarketplaceJson` (`worker-runtime.ts`) and all of the new `worker-image-inputs.ts`
  (`committedImageInputs`, `IMAGE_CONFIG_KEYS` and the `CommittedImageInputs` type: the image keys of
  `maestro.json` and the Dockerfile fragment read from the default branch's commit; the git runner is
  injected). That module imports `worker-runtime.ts`, `worktree-teardown.ts` (new to this bundle) and a type
  from `worktree-footprint.ts`. The launcher calls `rt.committedImageInputs`, so the `216` test covers it.
  `maestro-skill-availability` adds `writableHolder` and `pinnedToolCheck` (`protected-plugin.ts`: the pinned
  build refuses a plugin or marketplace folder a sandboxed session can write). `maestro-worker-runtime.cjs`
  requires that bundle with no try/catch and calls them as `skillLib.<name>`, which the `216` test does not
  check. `maestro-epic` re-exports `OS_JUNK_FILES` (`worktree-footprint.ts`, `331`): `maestro-epic.cjs`
  reads `epics.OS_JUNK_FILES` with no guard to treat a task folder holding only OS junk files as missing, so a
  stale bundle fails there with a `TypeError`. No new built-ins; the grep stays `0`.
- `235`: a manager scope is an epic slug or a lone task's `task:<NNN>`, kept under `.claude/managed-tasks/`.
  `maestro-epic` re-exports the scope helpers from `epics.ts` (`MANAGED_TASKS_DIR`, `isTaskScope`,
  `isValidScope`, `canonicalScope`, `taskScopeNumber`, `taskScopeFor`, `scopeOfTask`, `taskScopeOfTask`,
  `resolveScopeTask`, `openTaskScope`, `listTaskScopes`, `listManagerScopes`), which `maestro-epic.cjs`,
  `maestro-approval-guard.js`, `maestro-epic-channel.cjs` and `maestro-worker-runtime.cjs` call. In
  `maestro-session`, two names keep their arity but answer differently: `rederiveSessionName`
  (`session-name.ts`) also reads `managed-tasks/*/state.json`, and `checkWorktreeWrite` allows
  `.claude/managed-tasks`. Only a rebuild carries either. No new imports; the grep stays `0`.
- `338`, `342`: `maestro-epic` re-exports `formatInboxEntryWithBody` (`epics.ts`, `reports` prints a short
  entry's body), `approvalDecisionMessage` (`worker-delivery.ts`, the line `approve` types),
  `filedQuestionsReason` (`worker-question-gate.ts`) and `fileWorkerQuestions` (`worker-question-filing.ts`,
  new to this bundle, `node:crypto` since `342`). `342` adds `writeQuestionText` (`epics.ts`: a question filed
  from its text under a key, no file in the worktree), `partlyFiledQuestionsReason` and `questionGateDenial`
  (the whole deny of `maestro-worker-question-gate.js`, which never throws). The hook calls
  `epics.questionGateDenial` inside a try/catch, so a stale bundle without it keeps the manual refusal text.
  No new export was renamed or removed; the grep stays `0`.
- `340`: the new `maestro-report-reconcile` entry (see the entry list above). `maestro-install.js` and
  `install.ts` both copy the CLI and its lib into projects; the CLI's guarded `require` turns a failed
  load into `cannot load lib/maestro-report-reconcile.cjs (…)` rather than a crash.
- `344`: `maestro-report-reconcile` adds `applyReportReconciles`, `summarizeReportReconcile`,
  `reportReconcileDetail`, `readProjectTextFile` and `readReconcileManifest` (`report-reconcile.ts`: `list`'s
  short per-copy form, `show <agent>`, `apply --manifest`, and the in-checkout read of the manifest and merged
  files). `maestro-report-reconcile.cjs` calls them with no `typeof` check, so a stale lib fails `list`, `show`
  and both `apply` forms with a `TypeError`. `maestro-skill-availability` re-exports `protectedCommandWithWhy`
  (`protected-plugin.ts`): the CLI calls it inside a try/catch to name the protected re-run on a refusal, so a
  stale bundle only drops that command. No new built-ins.
- `346`: `maestro-session` adds `forkTemplateOf`, `templateNameOf` and the `ForkTemplateLookup` type (the new
  `fork-template.ts`, `fs`/`path` only: a project fork's template name, read from its `.claude/agent-forks.json`
  record). `checkChannelWrite` keeps its name and arity but answers differently: a renamed fork of a
  channel-only agent (`reviewer-cold` from `reviewer`) is now channel-only, and an unreadable record makes a
  project agent count as one. Only a rebuild carries that to `maestro-channel-write-guard.js`.
  `maestro-workflow-drift.cjs` requires `forkTemplateOf` in a try/catch behind a `typeof` check, so a stale
  bundle silently judges every fork by its own name. `agent-sync.ts` now takes `templateNameOf` from the same
  module, so `maestro-agent-sync` regenerates too. The grep stays `0` on both.
- `348`: `maestro-session` adds all of three new modules: `plan.ts` (the success-path plan:
  `PLAN_STEP_STATUSES`, `isStepFinished`, `isMarkTaskDoneLabel`, `isPlanStepStatus`, `planOf`, `buildPlan`,
  `planForWorkflow`, `setPlanStep`, `resetFrom`, `renderPlan`, `unfinishedSteps`, `advancePlan`,
  `agentStepIndexes`), `handback-judge.ts` (the one hand-back judge: `judgeReport`, `handbackRoute`,
  `recordedWorkflow`) and `next-action.ts` (`runKey`, `isRunSettled`, `dispatchedAgentType`, `runStartAt`,
  `settleHandback`, `nextAction`, `edgeCommand`, `parseReportEnvelopes`, `mergeSettledWrite`). Callers:
  `maestro-task-status.cjs` (`plan`, `plan-step`, `next`), `maestro-set-session-workflow.cjs` (records the
  plan), the SubagentStop hook (judge, settled runs) and the new `maestro-next-action.js`
  (`UserPromptSubmit`, a `HOOK_SCRIPTS` entry, so it has a `.claude/scripts` mirror). That hook destructures
  them with no `typeof` check; a stale bundle leaves them `undefined`, the first call throws inside its
  fail-open try, and it silently prints no next action. The three modules import only `src/core` modules
  (`success-path.ts`, the `handoff-*` modules, `resume-delivery.ts`, `human-review-gate.ts`, `agent-runs.ts`);
  the grep stays `0`.
- `350`: a renamed fork plays its template's role. `maestro-session` adds `forkRecordRoots` (moved from
  `channel-write-guard.ts`), `roleOf`, `roleResolver` and `roleRoots` (`fork-template.ts`: the role read from the
  fork records of the project folder and the main checkout, since a worker worktree has no `agent-forks.json`)
  and `handoffCandidates` (`handoff-payload.ts`: the handoff ids to try for a sender/receiver pair, by name then
  by role). `testHintRoutes` (`handoff-routes.ts`) gains an optional third argument, `roleOf`: without it every
  agent plays its own name (the pre-`350` answer), and the receiver is now each test-role node's own agent, so
  one sender can get several hint routes. `maestro-inject-agent-context.js` and `maestro-handback-gate.js` call
  the role helpers behind a `typeof` check, so a stale bundle silently falls back to bare names. No new
  built-ins; the grep stays `0`.
- `355`: two bundles grow for the worker image record and the refused-launch inbox entry.
  `maestro-worker-runtime` adds `IMAGE_RECORD_FILE`, `imageRecordPath`, `writeImageRecord`, `readImageRecord`,
  `removeImageRecord`, `pruneImageRecord`, `checkImageRecord` and `unknownImageCheck` (`worker-image-record.ts`, `368`).
  The launcher calls `writeImageRecord`, `readImageRecord`, `checkImageRecord`, `pruneImageRecord` and
  `unknownImageCheck` as `rt.<name>` (`image`, `image --check`, `prune`), so the `216` test covers them.
  `maestro-epic` adds `writeLaunchFailed`, `launchFailedText` and `readyNeedsImageCheck` (`epics.ts`) and
  re-exports `unknownImageCheck`. `maestro-worker-runtime.cjs run` calls `epics.writeLaunchFailed` inside a
  best-effort try/catch (a stale bundle only loses the inbox entry; the refusal still prints), but
  `maestro-epic.cjs ready` calls `epics.readyNeedsImageCheck` with no guard, so a stale epic bundle fails
  `ready` with a `TypeError`. No new imports; the grep stays `0` on both.
- `357`: `normalizeHandoffLabel` (`handoff-label.ts`, in `maestro-session`) keeps its name and arity but also
  drops one or more well-formed closing tags at the very end of a label (`success</result>` reads as
  `success`). Like `183`, only a rebuild carries it to `lastHandoffLabel` and every hook that routes on a
  label. No new export or import; the grep stays `0`.
- `361`: numbered channel files (`<sender>.<round>.md`), so a later round never overwrites an earlier one.
  `maestro-session` adds `roundFileOf`, `roundFileName`, `matchesRoundFile`, `roundNameMatches`,
  `newestRounds` and `highestLaneRound` (`handoff-channels.ts`), `givenRound`, `recordGivenRound`,
  `resumeHandover` and the `ResumeHandover`/`ResumeHandoverInput` types (`resume-delivery.ts`: the session's
  `payload_rounds`) and `channelRound` (`plan.ts`: continues above the plan's `round_base`). Callers:
  `maestro-inject-agent-context.js` (`channelRound`, `givenRound`, `recordGivenRound`, `newestRounds`,
  `roundFileOf`), `maestro-resume-target.cjs` (`resumeHandover`, `givenRound`),
  `maestro-set-session-workflow.cjs` (`highestLaneRound`) and `maestro-task-status.cjs` (`highestLaneRound`,
  `givenRound`). Every call sits behind
  a `typeof … === "function"` check, so a stale bundle fails no test and silently keeps the pre-`361`
  behaviour (no round recorded, every current-run file delivered); only a rebuild carries the rounds. The grep
  stays `0`.
- `364`: no new export. The new `write-tools.ts` (`WRITE_TOOLS`, `WRITE_TOOL_PATH_KEYS`; imports nothing) is
  the one write-tool list, read by `handoff-label.ts`, `worktree-write-guard.ts` and `write-scope.ts`, so it
  rides `maestro-session` and `maestro-epic`: an edit to it regenerates both. The new `descriptor-check.ts`
  (`openCheckedFile`, `fs` only) rides `maestro-report-reconcile`. `success-path.ts` gains `nodeById`,
  `nodeInstance` and `nodeAgent`, which `handoff-routes.ts` now calls; the route answers are unchanged.
- `365`: `maestro-epic` adds `checkTaskWorktreeCommitted` and the `TaskWorktreeVerdict` type, and
  `maestro-session` adds `isToleratedWorktreeStatusLine` (both `landing-guards.ts`). `maestro-epic.cjs` calls
  `epics.checkTaskWorktreeCommitted` with no guard before a `Merge request:` report and before
  `approval-request --stop merge`, so a stale epic bundle fails both with a `TypeError`.
  `maestro-task-status.cjs` destructures `isToleratedWorktreeStatusLine` with no guard for `merge`'s own
  dirty-worktree filter, so a stale session bundle fails every `merge`. No new imports; the grep stays `0` on
  both.
- `371`: `maestro-epic` adds `showPostMortem`, `formatPostMortemShow`, `archivePostMortem` and
  `POST_MORTEM_ARCHIVE_FILE` (`epics.ts`). `maestro-epic.cjs post-mortem-show` calls the first two with no
  guard, so a stale epic bundle fails that command with a `TypeError`. `archivePostMortem` runs inside
  `runEpicBoundary` (`epic-boundary.ts`, whose `formatBoundary` now prints the archive line), so no script
  calls the export directly; a stale bundle simply never archives. `formatPostMortemReview` and
  `recordPostMortemItem` keep their names and arity but answer differently (one short line per item; ids
  count across the archive), so only a rebuild carries them. No new imports; the grep stays `0`.
- `406`: `maestro-session` adds `writeStartMark`, `startStepRefusal` and `commitStopRefusal` (`worker-hook-proof.ts`,
  the proof that a Docker worker's hooks run) and `SESSION_START_MARK_NAME` (`session-paths.ts`). It drops
  `managedCopyOwnsGuard` and `MANAGED_SETTINGS_PATH` (`hook-arbitration.ts`). `worker-hook-proof.ts` brings
  `session-heartbeat.ts` (`isShellName`) and `gate-project.ts` into the bundle. `maestro-session-heartbeat.js`
  destructures `writeStartMark` with no guard, but calls it inside a `try`, so an older bundle leaves no mark.
  `maestro-step1-gates.cjs` and `maestro-epic.cjs` check their calls the same way, and an older bundle refuses
  the commit stop by name. `maestro-worker-runtime` takes `hooksRoot` as the third argument of
  `containerSettingsOverride` (optional: an older caller gets no Maestro hooks in the override). The grep stays `0`.

- `403`: `maestro-epic` re-exports `foldFactsFor` (`epics.ts`, the fold facts of a scope). `formatEpic` and `formatReady` take an optional `FoldFacts`; without it they print every row, so an older caller still works. The grep stays `0`.

## The orchestrator description list (`278`)

`maestro-skill-regions` exports `syncOrchestratorDescription`, `frontmatterDescription` and `PRIOR_ORCHESTRATOR_DESCRIPTIONS` (from `src/core/skill-regions.ts`). Both installers call `syncOrchestratorDescription`, so an edit to the prior-description list is a `src/core` edit: rebuild the bundle and refresh the `.claude/scripts/lib` mirror like any other. See `updating-maestro`'s frontmatter trap for when a template description needs an entry there.

## Why the build is so specific

- **`absWorkingDir` is pinned to the app root.** esbuild stamps a `// <path>` comment above each
  bundled module _relative to its working directory_, so the bundle's bytes depend on where the
  build was launched. Without the pin, `pnpm --filter maestro build:plugin-libs` and
  `node apps/maestro/scripts/build-plugin-libs.mjs` from the repo root produce a spurious diff.
- **`tsconfig` is pinned to `tsconfig.node.json`.** esbuild otherwise walks up for one, and `strict`
  there is what makes it emit `"use strict";`. A previous move changed which file that walk found and
  the bundles silently came out non-strict — nothing failed, the hooks just stopped throwing on the
  assignments strict mode catches.
- **Node built-ins stay `external`.** In particular `node:sqlite`: keeping the `require()` in the
  output is what lets `maestro-skill-tags.cjs` degrade gracefully on an older `node` on the session's
  PATH, since the script's own try/catch can catch it. An inlined shim would throw at a different,
  harder-to-catch point.

## Files

| File                                           | Role                                                        |
| ---------------------------------------------- | ----------------------------------------------------------- |
| `apps/maestro/scripts/build-plugin-libs.mjs`   | The generator. Carries the reasoning above in comments.     |
| `apps/maestro/src/core/plugin-entries/*.ts`    | The twenty-one entry points — thin re-exports of `src/core`. |
| `plugins/maestro/scripts/lib/*.cjs`            | Committed output, banner-marked `DO NOT EDIT`.              |
| `apps/maestro/test/core/parity.test.ts`        | Differential test vs legacy CJS, plus bundle freshness and mirror checks. |
| `apps/maestro/test/core/avatar-parity.test.ts` | Unrelated drift check: avatar part ids vs the renderer manifest. |
| `apps/maestro/test/helpers/mirror-parity.ts`   | `staleMirrors` / `describeStale`, behind the mirror checks. |
| `apps/maestro/src/core/runtime-helpers.ts`     | `213`: the one home for the small shared runtime helpers (`isProcessAlive`, `sleepSync`, `writeAtomic`, `realPathOrResolved`, `realResolve`, `gitdirOf`, `taskStem`, `hasAcceptanceCriteria`, `shellQuoteAlways`, `shellQuoteIfNeeded`). Imports only `fs`/`path`, so every bundle can carry it; no module keeps its own copy. |

## Relationships

- [`agent-fork-sync`](../agent-fork-sync/SKILL.md) — what `maestro-agent-sync` carries, and why it
  must stay free of `node:sqlite`.
- [`global-stores`](../global-stores/SKILL.md) — five of the generated entries are its stores, and
  the two splits (`031`'s `agent-fork-record.ts`, `033`'s `handoff-seeds.ts`) that keep the bundles
  above free of them.
- [`agents-view`](../agents-view/SKILL.md) — what `maestro-agent-sync` computes, and the app-side
  surface that shares the verdict with the CLI.
- [`maestro-config-model`](../maestro-config-model/SKILL.md) — `maestro-session` and
  `maestro-skill-regions` read and rewrite what it defines.
- `maestro-architecture` and `updating-maestro` (at the repo root `.claude/skills`) — the hooks
  that consume these bundles, and the _other_ staleness problem (delivery, not generation).
- `installing-maestro`'s **hook arbitration** sub-concept — `projectOwnsHook` ships through the
  `maestro-session` bundle, so editing `hook-arbitration.ts` without re-running the build leaves the
  plugin's hooks arbitrating with the old rule. Since `290` `hook-arbitration.ts` also rides
  `maestro-skill-availability` and `maestro-worker-runtime`, so an edit there regenerates all three.

## The approval guard and its bundle (`228`)

`approval-guard.ts` rides the `maestro-epic` bundle, and `maestro-approval-guard.js` (hand-written) requires it, so an edit to the guard needs `just plugin-libs`, a plugin version bump (0.16.11, then 0.16.12 to 0.16.15 for the fix that stops the guard judging the real epic CLI file as a run: the guard compares a script's text with the CLI and library bundle found only in its own `__dirname`, that folder's parent and its `lib` sibling (never a project-root ancestor; from the app's source tree it also trusts that checkout's `plugins/maestro/scripts`), so the bundle keeps working only while the CLI ships beside it) and, on the host, `pnpm refresh:runtime` for the `.claude/scripts` mirrors (the parity test names them). The guard reads a file an interpreter runs (`scriptSource`, size-capped at 1 MB, relative to the call's cwd), so it touches `fs` at judgement time, and since `316` it also spawns a real shell to expand a script word (`fs`/`path`/`child_process`; `grep -c "node:sqlite"` stays `0`). The hook script's pre-filter lets through any command naming an interpreter, `eval`, `env`, `source` or `.`, a program word the shell expands (`*?[{`) and a `$`-held or `$'…'`-decoded program word; a pre-filter regex that misses a form skips the bundle entirely, so widen it with any new run form the guard learns. Known limits: a script that builds the command from pieces, and code a test runner runs without the call naming its file, are not seen (the guard's tests pin both). A missing file, a folder, or a path containing `$` passes (nothing runs, or an accepted limit). Since `316` a script a **shell** runs that the guard cannot read (not a regular file, over 1 MB, unreadable) fails **closed**, for every session, manager included, with a workaround in the refusal; another interpreter's unreadable file still passes. `guard-design` owns the full rule set.

## Sub-concepts

- [Parity tests](sub-concepts/parity-tests.md) — the snapshot baseline, why it is not the live file,
  the user-visible strings it freezes byte for byte, and the freshness/manifest/mirror blocks.
