# The `maestro-session` bundle

Every hook requires it. `fs`/`path` only: no `node:sqlite`, no `child_process` (git runners, sleeps and
readers are injected). The full export list is `plugin-entries/maestro-session.ts`; this file records what
each module is for, its callers where a stale bundle matters, and its traps.

"No guard" = a stale bundle throws a `TypeError`. "Silent" = it keeps the old behaviour with no error.

## Session, identity and liveness

- `session-paths.ts`: `resolveSessionId`, `sessionPathsFor`, `ensureSessionPaths`, `listSessionIds`,
  `removeSessionState`, `LEGACY_SESSION_FILES`, `SESSION_START_MARK_NAME`…
  - `451`: `ensureSessionPaths` answers `null` for a session the app swept, unless its fourth argument says
    `revive`. Silent: a stale bundle ignores the argument and remakes the folder.
- `session-runtime.ts`: `ensureSessionRunId`, `SESSION_LOG_FILE`.
- `session-state.ts` (`451`): every `session.json` write, under the session's lock and onto a fresh read.
  `updateSessionState` (change part of it), `writeSessionChange` (apply a state computed earlier),
  `readSessionStrict`, `withSessionStateLock`, `isSessionStateUnreadable`; `dir-lock.ts`: `isDirLockBusy`.
  The hooks (`maestro-subagent-log.js`, `maestro-next-action.js`, `maestro-handback-gate.js`) and
  `maestro-resume-target.cjs` call them inside a fail-open try, so a stale bundle is silent there: marks are
  not recorded, the hand-back gate never refuses, a prompt that settles a run gets no next action. Also called by
  `maestro-inject-agent-context.js`, `maestro-task-status.cjs` and `maestro-set-session-workflow.cjs`.
- `session-name.ts`: `sessionNameFor`, `entranceRoleFor`, `noteEntrance`, `titleFor`,
  `storedSessionName`, `rederiveSessionName` (also reads `managed-tasks/*/state.json` since `235`: same
  arity, different answer). Read by `maestro-session-name.js`, `maestro-task-status.cjs claim` and
  `maestro-epic.cjs`.
- `session-heartbeat.ts`: `heartbeatVerdict`, `heartbeatTick`, `heartbeatTargets`, `processInfo`,
  `parsePsLine`, `HEARTBEAT_*`. Read by `maestro-session-heartbeat.js` and `maestro-task-status.cjs`. It
  reads `/proc` and never spawns; the macOS `ps` call is in the hook. `claims.ts` imports it, so
  `maestro-epic` moves too.
- `worker-hook-proof.ts` (`406`): `writeStartMark`, `startStepRefusal`, `commitStopRefusal`, the proof
  that a Docker worker's hooks run. The heartbeat hook calls `writeStartMark` inside a `try`, so an older
  bundle leaves no mark; `maestro-step1-gates.cjs` and `maestro-epic.cjs` check their calls, and an older
  bundle refuses the commit stop by name.
- `runtime-version.ts`: `compareRuntimeVersions`, `runtimeNeedsRefresh`, `pluginBehindWarning`
  (`maestro-session-heartbeat.js` destructures it with no guard).
- `run-metrics.ts`: `recordSessionRun`, `readMetrics`, `renderMetricsDigest`, `compactMetrics`. Called by
  both SessionEnd cleanup hooks and `maestro-team-meeting.cjs`.
- `meeting-mode.ts`: the team-meeting flag (`readMeeting`, `startMeeting`, `closeMeeting`,
  `meetingNotice`…) and the owner-run marker (`startOwnerRuns`, `ownerRunFor`, `closeOwnerRuns`). Read by
  the SubagentStart/Stop hooks, the write guard and `maestro-set-session-workflow.cjs`.
- `runtime-helpers.ts`: `writeAtomic`. `maestro-validate-tasks.js` writes its `tasks.json` through it with
  no guard, so a stale bundle makes the hook throw at the first write.

## Project root and hook arbitration

- `hook-arbitration.ts`: `projectOwnsHook`, `containerRunsProjectHooks` (`MAESTRO_WORKER_HOOKS=project`
  makes the plugin copies stand down, inside `pluginCopyStandsDown`; the three deny-only guards never call
  it, `406`).
- `gate-project.ts`: `projectRootCandidates`, `hasMaestroProject`, `checkoutRootOf`,
  `enclosingProjectRoot`, `locateSessions`, `hookProjectDir` (the root from a subfolder session). The one
  walk, also imported by `session-name.ts` and `hook-arbitration.ts`.
- `gateProjectConfig` (`gate-project.ts`, `289`): the one config read the approval guard, the human-review
  gate and the worker-question gate trust: main's `maestro.json` for a confirmed worktree, `{ refused }`
  otherwise (see `maestro-architecture`'s "Things that bite"). All three call it with no guard, so a stale
  bundle fails each gate.

## Channels and handoffs

- `handoff-channels.ts`: `channelDir`, `laneFor`, `writeStamp`, `readLane`, `retire`, `sweep`,
  `formatStampedContent`/`parseStampedContent`, `unstampedFilesOf`, `CHANNEL_AGE_CAP_MS`,
  `CLAIM_IDLE_CAP_MS`; gaps: `isGapReport`, `acknowledgeGaps`, `parseGapsHandled`;
  `channelPathFor`, `retireScope`, `recordActiveTask`, `contextDir`, `channelAbsPath`.
  - Scopes (`144`): `channelScopeOf`, `channelScopeFromState`, `channelRelPath`, `isChannelScope`,
    `consumedDir`, `pendingLanes`. **Every lane function takes a `scope` argument**, as do
    `payloadRoutes`, `pendingResumeDeliveries`, `retireResumeDeliveries`, `closeMeeting` and
    `closeOwnerRuns`. The export test can't see an old call shape; only the hook tests can.
  - `channelRootRef` (`294`: lanes resolve to the main checkout). Stale:
    `maestro-channel-write-guard.js` calls it inside a fail-open try, so the worktree write check is
    **silently off**; `maestro-inject-agent-context.js` has no guard, so the agent gets no context.
    `maestro-resume-target.cjs` is the third caller.
  - Numbered files `<sender>.<round>.md` (`361`): `roundFileOf`, `roundFileName`, `matchesRoundFile`,
    `newestRounds`, `highestLaneRound`, with `givenRound`/`recordGivenRound`/`resumeHandover`
    (`resume-delivery.ts`) and `channelRound` (`plan.ts`: continues above the plan's `round_base`). Every
    call sits behind a `typeof` check. Silent: no round recorded, every current-run file delivered.
- `handoff-seeds.ts` (imports **nothing**, keep it so) and `global-handoff.ts`: `SEED_HANDOFFS`,
  `isSeededHandoff`, `isValidHandoffId`, `resolveHandoff`, `readGlobalHandoff`.
- `handoff-routes.ts`: `handoffRoutes`, `routesFrom`, `handoffPairs`, `laterSuccessSteps`,
  `testHintRoutes` (optional third argument `roleOf`; without it every agent plays its own name. The
  receiver is each test-role node's own agent, so one sender can get several hint routes).
  - `brokenTestsRefreshRoutes` (`457`): the test payload a builder writes again after a cold review fix.
    Never merged into `handoffRoutes`. `maestro-inject-agent-context.js` checks it with `typeof`. Silent: the
    builder is not told to write it.
- `handoff-route.ts`: `resolveHandoffRoute`, `resolvedEdgeLabel`. Called by `handoff-check.ts` and the
  loop-back payload expectation. `457`: with verdict SUCCESS, a label that is only the success receiver's
  name routes as success, unless a condition edge leads there too, a condition label fits the word, or the
  sender has several success receivers (the last is part of `receiverShared`): then it is ambiguous. Same
  arity, different answer.
- `handoff-check.ts`: `checkPayload`, `BLOCKED_LABEL`, `checkBrokenTestsRefresh` (`457`), and
  `isBlockingIssue`, the one test of whether an issue holds the route back (a near-miss and a `non_blocking`
  one do not).
- `handoff-payload.ts`: `payloadRoutes`, `payloadRequirement`, `brokenTestsRefreshRequirement`,
  `payloadWrittenSince`, `runStartedAt`, `agentRunStartedAt`, `readProjectHandoff`, `handoffCandidates` (ids
  to try for a pair, by name then by role). The global tier is passed **in** as a reader, which keeps sqlite
  out.
- `handoff-label.ts`: `lastHandoffLabel`, `handbackHandoff` (`sendMessageHandoff` stays as an alias),
  `HANDBACK_TOOLS`, `isHandbackCall`, `isInterimStop`, `landedHandback`; `awaitHandback`,
  `hasHandbackCall`, `HANDBACK_WAIT_MS`, `HANDBACK_POLL_MS` re-read a transcript Claude Code hasn't
  finished writing. `normalizeHandoffLabel` strips a repeated `HANDOFF:` prefix (`457`), quotes, trailing
  `. , ; : !` (`183`), well-formed closing tags at the very end (`success</result>` → `success`, `357`) and
  one payload note at the end (`success (payload: <path>)`, or cut off as `success (payload`, → `success`,
  `453`; any other parenthesised text, `(payload)` included, stays in the label): same arity, different
  answer. `maestro-subagent-log.js` reads labels through `lastHandoffLabel` too (`453`), with no parser of
  its own.
- `text.ts`: `handoffStatus` (`457`), a label's status, shared with the Log tab. `maestro-post-mortem.js`
  has no guard.
- `resume-delivery.ts`: `pendingResumeDeliveries`, `recordResumeDeliveries`, `latestWorkflowHandoff`,
  `expectedLoopbackPayloads`, `missingLoopbackPayload`, `appendHandoffIssue`. Read by
  `maestro-resume-target.cjs` and the SubagentStop hook; `maestro-task-status.cjs` calls
  `appendHandoffIssue` with no guard when it settles interim stops.
  - `fallbackDeliveries`, `payloadDeliveredAfter` (`223`): the orchestrator's own fallback payload carries
    no run stamp, so `pendingResumeDeliveries` never lists it. `maestro-resume-target.cjs` adds these to
    its count and `maestro-post-mortem.js` uses them so a delivered payload is not reported missing.
  - `recordPathDeliveries`, `dropPathDeliveries`: the session's `path_deliveries`, channel files a cold
    start named by path.
  - `stampLateHandback` (`457`): `maestro-resume-target.cjs` calls it behind `typeof`. Silent: a late
    hand-back's files stay unstamped, so its payload reads as missing.
- `context-budget.ts` (`300`): `fitContext`, `contextBudget`, `spillPointer`, `HOOK_OUTPUT_CAP`,
  `CONTEXT_BUDGET*`. Keeps SubagentStart's `additionalContext` under Claude Code's 10,000-character cap by
  moving parts to `<scope>/.context/<agent_id>/`. `maestro-inject-agent-context.js` has no guard, and
  `maestro-subagent-log.js` requires `dropPathDeliveries`.
- `interim-stop.ts` (`160`): `recordInterimStop`, `clearInterimStop`, `noteDispatch`,
  `settleInterimStops`. Read by the SubagentStart/Stop hooks and `maestro-task-status.cjs` (`handoff-issues`,
  `next`, and `plan-step` with `landedOnly`, `457`: a stale bundle ignores that argument and may settle other
  stops as missing).
- `late-handback.ts` (`457`, `fs` only): `withLateHandbacks` folds each logged late hand-back into its interim
  stop, in place; running it twice changes nothing. `next-action.ts` and `resume-delivery.ts` read the log
  through it. `maestro-inject-agent-context.js` and `maestro-resume-target.cjs` call it behind `typeof`. Silent: a late
  hand-back reads as an interim stop.

## Plan, hand-back and next action

- `handback-gate.ts` (`275`): `judgeHandback`, `acceptedLabels`, `handbackRefusalReason`,
  `refusedThisRun`, `recordHandbackRefusal`, `clearHandbackRefusal`, `DELIBERATELY_UNROUTED`. Backs
  `maestro-handback-gate.js` (PreToolUse on `SubagentHandback|SendMessage`). Pure: the refusal record is
  passed in and returned, never read from disk.
- `348`: `plan.ts` (the success-path plan: `planOf`, `buildPlan`, `planForWorkflow`, `setPlanStep`,
  `resetFrom`, `renderPlan`, `unfinishedSteps`, `advancePlan`…), `handback-judge.ts` (the one hand-back
  judge: `judgeReport`, `handbackRoute`, `recordedWorkflow`) and `next-action.ts` (`nextAction`,
  `settleHandback`, `isRunSettled`, `runKey`, `edgeCommand`, `parseReportEnvelopes`; `mergeSettledWrite` is
  re-exported from `session-state.ts`). Callers: `maestro-task-status.cjs` (`plan`, `plan-step`, `next`),
  `maestro-set-session-workflow.cjs`, the SubagentStop hook, and `maestro-next-action.js`
  (`UserPromptSubmit`), whose fail-open try makes a stale bundle silent: it prints no next action.
- `fork-template.ts`: `forkTemplateOf`, `templateNameOf` (a fork's template, from
  `.claude/agent-forks.json`), `forkRecordRoots`, `roleOf`, `roleResolver`, `roleRoots` (`350`: a renamed
  fork plays its template's role, read from the project folder **and** the main checkout, since a worker
  worktree has no `agent-forks.json`). `maestro-workflow-drift.cjs`, `maestro-inject-agent-context.js` and
  `maestro-handback-gate.js` check with `typeof`. Silent: every fork is judged by its own name.
  `agent-sync.ts` imports the module, so `maestro-agent-sync` moves too.

## Write guards and review gate

- `channel-write-guard.ts`: `checkChannelWrite`, `isChannelOnlyAgent`, `CHANNEL_ONLY_AGENTS`, behind
  `maestro-channel-write-guard.js`. Since `346` a renamed fork of a channel-only agent is channel-only, and
  an unreadable record makes a project agent count as one: same arity, different answer.
- `channel-write-log.ts`: `logChannelWriteAttempt`, `channelWriteLogPath` (the guard's attempts, at
  `.claude/logs/channel-write-guard.jsonl` in the main checkout).
- `worktree-write-guard.ts`: `checkWorktreeWrite` (takes `channelScope`; allows `.claude/managed-tasks`).
  `MAIN_CHECKOUT_SHARED_DIRS` duplicates `worker-runtime.ts`'s `SHARED_WRITABLE_DIRS` on purpose, to keep
  that module out of this bundle; `host-worker-main-channels-294.test.ts` keeps the two equal.
- `repl-code.ts` (the channel-only Code Mode guard; imports nothing) is read by `channel-write-guard.ts`
  and `approval-guard.ts`; an edit moves this bundle and `maestro-epic`.
- `write-tools.ts`: `WRITE_TOOLS`, `WRITE_TOOL_PATH_KEYS`, the one write-tool list. Also moves
  `maestro-epic`.
- `human-review-gate.ts`: `checkHumanReview`, `currentReviewRound`, `currentReviewStop`, `reviewFileName`,
  `isReviewFile`, `HUMAN_REVIEW_LABEL`, `MANAGER_REVIEW_LABEL`, `isInMaestroRun`, `cannotTellReason`.
  Imports nothing: the file probe, the manager's name and the manager-approval verdict are passed in.
  `tasks.ts` inlines the same `.review(-N).md` pattern.

## Worktrees and landing

- `worktree.ts`: `mainCheckoutRoot`, `isLinkedWorktree`, `worktreeBranchFor`, `freeformBranchFor`…, and
  `brokenRegistrations`/`formatBrokenRegistration` (`281`: task folders whose `.git` file names a deleted
  `.git/worktrees/<name>`). `maestro-task-status.cjs` calls those two inside a try/catch. Silent: the
  report is dropped. `epics.ts` imports them too.
- `worktree-adoption.ts`: `worktreeHolders`, `adoptionVerdict`.
- `worktree-footprint.ts`:
  - `ignoredOnlyInWorktree`, `formatIgnoredNotice`, `provisionExcludedDirs`, `formatExcludedProvision`.
  - `isIgnoredFile`, `provisionIgnoredTask`, `formatIgnoredTaskProvision` (`244`: in ignored mode, copies
    the task file and the `.claude` runtime files a worker needs into its worktree).
  - `provisionWorktreeInclude`, `formatWorktreeInclude` (`265`: copies the ignored paths
    `.worktreeinclude` lists, merging `.claude/settings.local.json` rather than overwriting it; git itself
    matches the list).
  - `linkOnTheWay`, `plantedLinkAt`, `isLinkRefusal`, `writeFileNoFollow`, `copyFileNoFollow`,
    `readFileNoFollow` (`310`: no-follow writes for the unsandboxed host prepare inside a worker-writable
    worktree; see `guard-design`). `maestro-task-status.cjs` has no guard.
- `worktree-teardown.ts` (`284`): `runProjectCommand`, `tearDownWorktree`, `trustedTeardownCommand`,
  `teardownConfigRef`, `afterFailedRemoval`, `teardownRanNote` (also used by `maestro-epic.cjs`);
  `teardown-run-files.ts`: `teardownRunFiles`.
  `maestro-task-status.cjs` and `maestro-epic.cjs` have no guard, and `trustedTeardownCommand` runs on
  every merge even with no teardown set, so **a stale bundle breaks every merge**.
- `landing-guards.ts`: `gitTopLevel`, `trackerRelPath`, `locallyModifiedPaths`, `compareWithBranch`,
  `overwrittenByMerge`, `parseOverwriteError`, `mergeTaskTrackers`, `trackerMarksDone`,
  `projectPrefixFor`…
  - **Trap: two path bases**, repo paths (relative to the git top level, forward slashes,
    `diff.relative=false`) and project paths; only `projectPrefixFor` converts. Joining a repo path onto a
    project below the top level checks a path that does not exist, and passes.
  - `defaultBranch` answers `origin/HEAD` or `null`, with no fallback to a local `main`/`master` (`182`);
    `originHeadUnsetMessage` explains it. `maestro-epic`'s `checkReportCommit` refuses on `null`, so
    rebuild both.
  - `BOOKKEEPING_DIRS`, `isBookkeepingPath`, `bookkeepingChanges`, `bookkeepingSubject` (what `merge`
    commits first: `status.json`, `.claude/epics/**`, `scribe-output/**`, a task's `.review(-N).md`).
  - `formatOverwriteRefusal` takes a fourth argument, `planCommand`; an old caller prints `undefined`.
  - `isToleratedWorktreeStatusLine` (`365`): no guard, so a stale bundle fails every `merge`.
- `rebase-guard.ts`: `pathsRebaseRewrites`, `checkRebaseWritable`, `snapshotForRebase`,
  `restoreAfterFailedRebase` (check writability first, undo a failed start).
- `landing-plan.ts`: `planMerge`, `formatMergePlan`, `mergeStashName` (the read-only `merge-plan` report).
- `landing.ts`, `landing-user-files.ts`: the landing settings, `commitLandingRecord`,
  `landingRecordLine`, `landingRecordSubject`; `lockHolder` names the holder of code-graph's skills-update
  lock, or `""` for a bare-token, missing or malformed one. `landing.ts` also moves `maestro-epic`.
- `verify-command.ts`: `summarizeVerifyOutput`.
- `writing-style.ts`: `AGENT_STYLE`, `USER_STYLE` (`415`), the shared writing-style texts the SubagentStart hook injects and the orchestrator template repeats; `writing-style-415.test.ts` checks the two copies match.
