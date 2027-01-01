# The `maestro-epic` bundle

Behind `maestro-epic.cjs`, `maestro-epic-channel.cjs` (the doorbell MCP server, run from the plugin only),
the approval, human-review and question gates, and parts of `maestro-task-status.cjs` and
`maestro-worker-runtime.cjs`. No `node:sqlite`; it does require `child_process` (`epic-boundary.ts`,
`approval-guard.ts`, `worker-delivery.ts`). Full export list: `plugin-entries/maestro-epic.ts`.

"No guard" = a stale bundle throws a `TypeError`. "Silent" = it keeps the old behaviour with no error.

## `epics.ts`

- State and inbox: `epicOfTask`, `readEpicState`, `listEpicSummaries`, `checkNoteRoute`, `writeNote`,
  `formatInboxEntry`, `formatInboxEntryWithBody`, `acknowledgeMergeRequestReports`, `staleEpicStateMessage`.
- `epicOfTaskStrict` (`303`): a missing or unparseable tracker, or an unlisted task, is an error instead of
  "no epic". `maestro-epic.cjs of` has no guard. The lenient `epicOfTask` is unchanged for everyone else.
- Spawn list: `DEFAULT_SPAWN_CAP`, `workerNameFor`, `launchCommandFor`, `readyTasks`, `formatReady`.
  `foldFactsFor` (`403`) feeds an optional `FoldFacts` to `formatEpic`/`formatReady`; without it they print
  every row.
- Manager review: `MANAGER_REDIRECT_CAP`, `REVIEW_VERDICTS`, `isReviewVerdict`, `reviewHistory`,
  `writeReviewRequest`, `recordReviewVerdict`. Review ids are claimed from the inbox.
- Watch: `newInboxAnnouncements`, `inboxPointer`, `deliveryWords`, `reviewDeliveryWords`, `watchEndLine`,
  `waitingInboxCount`, `MANAGER_MESSAGE_MARKER`, `isValidPaneId`, `WATCH_*`; `newInboxViews` and
  `waitingInboxViews` for the doorbell server.
- Worker records: `currentLaunchSettings`, `recordedManagerApproval`, `managerApprovalForTask` (a worker's
  recorded `manager_approval` wins over the live config, through `gateManagerApproval`).
- `activeWorkerOfTask`, `launchPane` (`238`), both silent: an old bundle reads as "no worker" and `merge`
  removes the worktree as before; the launch-time record is skipped until the manager's `add-worker`.
- `isHostTaskWorker` (`315`): a recorded, unfinished host worker takes the merge turn as a Docker one does.
  Called behind `typeof` by `maestro-approval-guard.js`, `maestro-epic.cjs` and `maestro-task-status.cjs`.
  Silent: host workers keep the old rebase steps.
- Scopes (`235`): a manager scope is an epic slug or a lone task's `task:<NNN>`, kept under
  `.claude/managed-tasks/`. `MANAGED_TASKS_DIR`, `isTaskScope`, `isValidScope`, `canonicalScope`,
  `taskScopeFor`, `scopeOfTask`, `resolveScopeTask`, `openTaskScope`, `listTaskScopes`,
  `listManagerScopes`. Called by `maestro-epic.cjs`, `maestro-approval-guard.js`,
  `maestro-epic-channel.cjs` and `maestro-worker-runtime.cjs`.
- Questions: `writeQuestion`, `writeQuestionText` (filed from its text under a key, no file in the
  worktree), `recordAnswer`, `questionStatus`, `questionsGoToManager`, `questionDeliveryWords`.
- Refused launches (`355`): `writeLaunchFailed`, `launchFailedText` (the launcher's call is best-effort: a
  stale bundle only loses the inbox entry) and `readyNeedsImageCheck` (**no guard**: a stale bundle fails
  `ready`).
- `removeLandedTaskModules` (`282`): called by `maestro-task-status.cjs` after a clean-up, in a try/catch.
- Merge turns, test records, red suites (`288`). `testRecordGoesToFile` (`385`) has no guard, so a stale
  bundle fails `maestro-task-status.cjs tested`. `mergeTurnOf`, `recordTestRecord`, `readTestRecord`,
  `claimMergeTurn` and `releaseMergeTurn` keep their arity but read and write the turn and `.tested/`
  files (`merge-turn-files.ts`, which must never import `epics.ts`).
- Post-mortems (`371`): `showPostMortem`, `formatPostMortemShow` (no guard in `post-mortem-show`),
  `archivePostMortem`, `POST_MORTEM_ARCHIVE_FILE` (run inside `runEpicBoundary`; silent: never archives).
  `formatPostMortemReview` and `recordPostMortemItem` keep their arity but answer differently: one short
  line per item, ids counted across the archive.

## Other modules

- `epic-boundary.ts`: `runEpicBoundary`, `formatBoundary` (the end check scopes from each task's landing
  commit) and `recordEpicBase` (records main's HEAD as the base at the first claim, never moving it).
  `maestro-task-status.cjs claim` calls the last in a try/catch. Silent: the base stays unrecorded.
- `landing-guards.ts`: `checkReportCommit`, `shaCandidates`, `declaresDone`, `taskStatusOf` (the report's
  commit guard), `isMergeRequestReport`, and `checkTaskWorktreeCommitted` (`365`): called with no guard
  before a `Merge request:` report and before `approval-request --stop merge`, so a stale bundle fails
  both.
- `landing.ts`: `commitLandingRecord`, `landingRecordLine`. **`maestro-epic.cjs finish-worker` calls them
  with no guard after the worker is already recorded finished**, so a stale bundle fails late.
- `manager-approval.ts`: the approve, approval-escalate and approval-check commands, the gate's
  recorder and `parseEscalationAnswers`. The hook reads this bundle lazily, so an older install without it still works.
- `worker-coverage.ts` (`workerCoverage`) and the `gate-project.ts` it reaches (`gateProjectConfig`, `289`, `398`): a change to either is in the bundle, so it needs a plugin bump.
- `herdr-client.ts` is bundled here (`isHerdrPaneId`, the herdr port). `herdr-events.ts` must never be imported from this graph (`363`, see `managers-rail`).
- `worker-delivery.ts`: `deliverToWorker`, `deliveryReport`, `managerMessageLine`, `verdictMessage`,
  `mergeOutcomeMessage`, `answerMessage`, `approvalDecisionMessage`, `herdrPaneRunner`;
  `mergeOutcomeNotifiesWorker` (called inside the merge-outcome try/catch: no message, never a failed
  merge); `closeWorkerPane`, `closeReport` (`maestro-epic.cjs close-worker`, for a merged Docker worker's
  pane); `hostLaunchDisagreement` (`447`, `finish-worker` of a host worker: why its exempt form is refused,
  when the launch record says the task ran in Docker; `null` for a missing or unreadable record).
- `worker-question-gate.ts`: `checkWorkerQuestion`, `workerQuestionRefusal`, `filedQuestionsReason`,
  `partlyFiledQuestionsReason`, `questionGateDenial` (the whole deny of `maestro-worker-question-gate.js`,
  which never throws; an older bundle keeps the manual refusal text). `worker-question-filing.ts`:
  `fileWorkerQuestions`. Both question gates require this bundle **and** `maestro-session`.
- `manager-channels.ts`: `recordChannelsBlocked`, `clearChannelsBlocked`, `readChannelsBlocked`,
  `CHANNELS_BLOCKED_FILE`. Written by `channel-blocked`, read by the app for the `/maestro` warning. `446`: `MANAGER_AUTOCOMPACT`, `MANAGER_AUTOCOMPACT_ARGS`, `MANAGER_AUTOCOMPACT_FLAG` feed `manager-herdr-resume.ts` and `LAUNCH_COMMAND` in `maestro-epic-channel.cjs`, so a stale bundle keeps the old launch line.
- `manager-watch-reminder.ts` (`446`): `managerWatchReminder`, `managerReminderScope`, `managerReminderText`, `MANAGER_REMINDER_SOURCES`. `maestro-session-name.js` calls `managerWatchReminder` inside a try/catch and checks it is a function, so a stale bundle gives no reminder, silently.
- `merge-trust.ts` (`288`, `fs`/`path` only): launch records, `planTrust`, `classifyHostRun`,
  `decideFailure`. `maestro-task-status.cjs` loads it lazily through `epicLibFor288`; a runtime it cannot
  read is `unreadable`, never taken for a host one. `maestro-worker-runtime.cjs run` calls
  `writeLaunchRecord` from **this** bundle, not `rt`, so the `216` test misses it; a failed write starts no
  worker. `manager-approval.ts` imports it, so `maestro-worker-runtime` moves too.
- `merge-turn-gate.ts` (`297`): `judgeHandedMerge`, `handedMergeCommand`, `mergeTurnSteps`. Used by the
  approval guard, `merge-turn` and `tested`. The hook keeps the merge stop when `judgeHandedMerge` is
  absent.
- `worker-services*.ts` (`287`): `parseWorkerServices`, `servicesProjectName`, `removeWorkerServices`,
  `formatServicesRemoval`. `finish-worker` calls them for a Docker worker with no guard.
- `worktree-footprint.ts`: `OS_JUNK_FILES`, read with no guard to treat a task folder holding only OS junk
  as missing. `worktree.ts`: `mainCheckoutRoot`, `worktreePathFor`.
- `worker-runtime.ts`: `isContainerWorker`, `refreshRuntimeWords` (`maestro-task-status.cjs`'s refresh
  hint), `WORKER_BASE_ENV`, `mergeTurnInstall` (`457`: the install step of a Docker worker's merge turn;
  `maestro-epic.cjs` calls it with no guard, for a Docker worker only); `worker-image-record.ts`:
  `unknownImageCheck`.

## The approval guard

`approval-guard.ts` rides this bundle and the hand-written `maestro-approval-guard.js` requires it, so a
guard edit needs the rebuild, a plugin version bump and, on the host, `pnpm refresh:runtime`.
`guard-design` owns the full rule set; what is specific to the bundling:

- Exports: `approvalGuardHit`, `approvalGuardReason`, the approval-routing functions, `landingStops`;
  `containerProtections` and `textChecksNote` (`237`: whether the container's protections hold is judged
  from what the process can do (the approvals folder refuses writes, the signing key is unreadable), never
  from an environment variable; the note names the failed check); `renamedManagerHint` (`241`: for a session
  that is not the recorded manager, both names and "ask the user before `set-manager`"; empty for a
  recorded worker or an unnamed session).
- **The CLI must ship beside the bundle.** The guard recognises the real epic CLI by comparing a script's
  text with the CLI and bundle found only in its own `__dirname`, that folder's parent and its `lib`
  sibling, never a project-root ancestor. From the app's source tree it also trusts that checkout's
  `plugins/maestro/scripts`.
- It touches the disk at judgement time: `scriptSource` reads a file an interpreter runs (1 MB cap,
  relative to the call's cwd), and a real shell expands a script word.
- **The hook's pre-filter can skip the bundle entirely.** It passes on any command naming an interpreter,
  `eval`, `env`, `source` or `.`, a program word the shell expands (`*?[{`), or a `$`-held or `$'…'`
  program word. Widen it with any new run form the guard learns.
- The `INTERPRETER_RUN` literal in `maestro-approval-guard.js` is not a bundle import; a test holds it to
  `SHELL_NAMES`.
- Unreadable scripts: one a **shell** runs (not a regular file, over 1 MB, unreadable) fails **closed** for
  every session, manager included, with a workaround in the refusal; another interpreter's still passes. A
  missing file, a folder, or a path containing `$` passes.
- Known limits, pinned by tests: a script that builds the command from pieces, and code a test runner runs
  without the call naming its file, are not seen.
