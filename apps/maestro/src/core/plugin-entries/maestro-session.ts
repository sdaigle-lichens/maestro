// Bundle entry for plugins/maestro/scripts/lib/maestro-session.cjs.
//
// The export surface here must stay a SUPERSET of what the hand-written .cjs exported — the
// standalone hook scripts `require()` these names, so adding one is safe and renaming or removing
// one breaks a script that runs outside this workspace. `scripts/build-plugin-libs.mjs` bundles
// this file to CJS; a parity test asserts the original name list is still all there.

export {
  resolveWorkflowName,
  resolveSearchList,
  collectAgentSkills,
  bareAgentName,
  nodeLabel,
  successPathSteps,
  workflowNodeLabels,
} from "../success-path.js";

// The global handoff tier, read through the separate sqlite bundle with a lazy require (one
// definition for every hook that resolves a payload route).
export { readGlobalHandoff } from "../global-handoff.js";

// `415`: the shared agent-style text, injected inline on a workflow subagent's first run.
export { AGENT_STYLE, USER_STYLE } from "../writing-style.js";

// Hook arbitration: lets the plugin's copy of a hook stand down when the session's own project still
// registers the same hook itself (`290`: never on the payload cwd's settings). Required by every hook
// script the plugin ships, and a no-op in the copy of that same script installed into a project.
// `406`: the approval, secret and channel-write guards never stand down, so they use none of these.
export { projectOwnsHook, pluginCopyStandsDown, containerRunsProjectHooks } from "../hook-arbitration.js";

// `406`: the proof that hooks run in a Docker worker: written by the heartbeat hook, checked by the start step
// (maestro-step1-gates.cjs) and by the commit stop's approval commands (maestro-epic.cjs).
export { writeStartMark, startStepRefusal, commitStopRefusal } from "../worker-hook-proof.js";

export {
  readStdin,
  readJson,
  readLogLines,
  readSession,
  writeSession,
  ensureSessionRunId,
  appendSessionLog,
  sessionLogPath,
  SESSION_LOG_FILE,
} from "../session-runtime.js";

// `451`: every session.json write goes through one locked, re-read, unique-temp update; a file that does not
// parse is never read as an empty session.
export {
  SESSION_STATE_LOCK_NAME,
  SESSION_LOCK_WAIT_MS,
  SESSION_LOCK_STALE_MS,
  SessionStateUnreadableError,
  isSessionStateUnreadable,
  unreadableSessionMessage,
  readSessionStrict,
  updateSessionState,
  writeSessionChange,
  withSessionStateLock,
  type SessionChange,
  type SessionUpdateOptions,
  type SessionUpdateResult,
} from "../session-state.js";
export { DirLockBusyError, isDirLockBusy } from "../dir-lock.js";

// Per-session state directories (`064`). Every hook script and every orchestrator-invoked CLI
// resolves "which session am I" through this one module — payload `session_id` → the
// `CLAUDE_CODE_SESSION_ID` env var → `null` — and builds its paths from the result, so the three
// ephemeral files can never again be shared between two concurrent sessions. `fs`/`path` only, so
// it costs nothing against the "no node:sqlite in maestro-session.cjs" property below.
export {
  SESSIONS_DIR_NAME,
  SESSION_LOG_NAME,
  SESSION_STATE_NAME,
  SESSION_TASKS_NAME,
  SESSION_WORKTREE_NAME,
  SESSION_HEARTBEAT_NAME,
  SESSION_HEARTBEAT_PID_NAME,
  SESSION_START_MARK_NAME,
  readWorktreePointer,
  sessionDirsFor,
  SESSION_ID_ENV,
  LEGACY_SESSION_FILES,
  isValidSessionId,
  resolveSessionId,
  sessionsRoot,
  sessionPathsFor,
  resolveSessionPaths,
  ensureSessionsRoot,
  ensureSessionPaths,
  listSessionIds,
  removeSessionState,
  isResumableEnd,
  RESUMABLE_END_REASONS,
  SESSION_ENDED_NAME,
  isSessionEnded,
  type SessionPaths,
  type SessionIdSource,
} from "../session-paths.js";
// `443`: a final end keeps the folder, marked ended; a session that starts again removes the mark.
export { endSessionState, reopenSessionState } from "../session-end.js";

// The session heartbeat (`141`): the detached process `maestro-session-heartbeat.js` spawns at
// SessionStart, and the rule claims read from it. `fs`/`path` only (the script runs the non-Linux
// `ps` fallback itself) — keeps `grep -c "node:sqlite"` on maestro-session.cjs at 0.
export {
  heartbeatVerdict,
  heartbeatIntervalMs,
  heartbeatTargets,
  heartbeatTick,
  writeHeartbeatPid,
  isProcessAlive,
  processInfo,
  parsePsLine,
  watchedPid,
  parentProbe,
  type HeartbeatTargets,
  type HeartbeatTickInput,
  type HeartbeatTickResult,
  type ProcessInfo,
} from "../session-heartbeat.js";

// Agent channels (`036`) — lanes, stamps, retire, sweep. `fs`/`path` only, so this costs nothing
// against the "no node:sqlite in maestro-session.cjs" property below. Every lane function takes the
// session's channel scope (`144`), which `channelScopeOf` resolves.
export {
  channelScopeOf,
  channelScopeFromState,
  channelRelPath,
  channelPathFor,
  channelAbsPath,
  channelRootRef,
  contextDir,
  isChannelScope,
  NO_SESSION_SCOPE,
  consumedDir,
  pendingLanes,
  channelDir,
  laneFor,
  writeStamp,
  readLane,
  readConsumed,
  retire,
  unretire,
  sweep,
  retireScope,
  recordActiveTask,
  formatStampedContent,
  parseStampedContent,
  CHANNEL_AGE_CAP_MS,
  CLAIM_IDLE_CAP_MS,
  HEARTBEAT_INTERVAL_MS,
  HEARTBEAT_STALE_MS,
  HEARTBEAT_INTERVAL_ENV,
  unstampedFilesOf,
  isGapReport,
  acknowledgeGaps,
  parseGapsHandled,
  roundFileOf,
  roundFileName,
  matchesRoundFile,
  roundNameMatches,
  newestRounds,
  highestLaneRound,
  type ChannelFileMark,
  type ChannelEntry,
  type SweepResult,
} from "../handoff-channels.js";

// `416`: a finished task's channel folder, cleaned by the SessionStart and SessionEnd hooks and by
// `finish-worker`; the skill-gap reports left behind, listed and dropped by `gap-reports`.
export {
  cleanFinishedScopes,
  orphanGapReports,
  gapReportNotice,
  dropGapReports,
  type CleanFinishedOptions,
  type CleanFinishedResult,
  type GapReportRef,
} from "../finished-scopes.js";

// Handoff protocols (`033`), the parts that must reach the hook WITHOUT `node:sqlite`.
//
// `handoffRoutes` is the route walk the hook used to carry inline — lifted so the injector and the
// install-time sync cannot disagree about which routes a project has. `resolveHandoff` is the
// three-tier order, shared with the app for the same reason `resolveReport` is. `SEED_HANDOFFS` /
// `isSeededHandoff` are the floor: the sqlite tier lives in its own bundle the hook requires inside
// a try/catch, and this is what answers when that require throws. Keep `grep -c "node:sqlite"` on
// the generated maestro-session.cjs at 0.
export {
  handoffRoutes,
  routesFrom,
  handoffPairs,
  testHintRoutes,
  brokenTestsRefreshRoutes,
  laterSuccessSteps,
  type HandoffRoute,
} from "../handoff-routes.js";

// Config hygiene (`041`) — the collision the canvas already refuses to create (two placed
// instances on one workflow sharing a bare agent), reported wherever a config a human may have
// hand-edited is read: the app on load, `/maestro-update` before it re-renders, and install/update
// sync. Pure, leans on `bareAgentName` above — costs nothing against the "no node:sqlite in
// maestro-session.cjs" property.
export { duplicateAgentTypes, validateConfig, type ConfigIssue } from "../config-validate.js";

export {
  resolveHandoff,
  type HandoffResolution,
  type HandoffSource,
  type GlobalHandoffInput,
} from "../handoff-resolution.js";

export {
  SEED_HANDOFFS,
  PRIOR_SEEDS as PRIOR_HANDOFF_SEEDS,
  isSeededHandoff,
  isValidHandoffId,
  splitHandoffId,
  handoffId,
} from "../handoff-seeds.js";

// Resume-target resolution (`039`) — reads the same append-only log's `kind:"handoff"` entries as
// an agent-type -> agent-id index, so a condition edge routing back to an agent that already ran
// this run can be RESUMED instead of dispatched cold. No new state: `fs`-free, taking the log's
// already-parsed lines.
//
// `hasCompletedRun` (`040`) reads the same index for a different question — not "which agent_id
// should this resume", but "is THIS SubagentStart itself a resume" — so `maestro-inject-agent-context.js`
// can skip re-injecting static context that's already in the resumed agent's history.
export { agentRunsFromLog, resumeTarget, hasCompletedRun, type AgentRun } from "../agent-runs.js";

// Skill-id -> SKILL.md path resolution (`061`) — the runtime fallback for a project skill
// discovered outside the repository root's `.claude/skills`, which the Skill tool never indexes.
// `fs`/`path` only, so this costs nothing against the "no node:sqlite in maestro-session.cjs"
// property above; shared by `maestro-resolve-skill-path.cjs`, `maestro-inject-agent-context.js`,
// and `maestro-install.js`'s own `discoverProjectSkillIds`.
export {
  walkProjectSkillIds,
  resolveProjectSkillPath,
  isRootSkillPath,
  type ProjectSkillEntry,
  // `358`: a confined agent's injected skills as SKILL.md paths it can Read where it runs.
  skillReadPaths,
  skillReadLines,
  injectedSkillIds,
  type SkillReadPath,
} from "../skill-resolve.js";

// Git-worktree isolation for concurrent sessions (`074`). `fs`/`path` only — creating the worktree
// (which needs the git binary) lives in `maestro-task-status.cjs worktree`, not here. Keeps
// `grep -c "node:sqlite"` on the generated maestro-session.cjs at 0.
export {
  mainCheckoutRoot,
  isLinkedWorktree,
  taskNumber,
  worktreeBranchFor,
  worktreePathFor,
  freeformBranchFor,
  freeformWorktreePathFor,
  isFreeformBranch,
  brokenRegistrations,
  formatBrokenRegistration,
  type WorktreePointer,
} from "../worktree.js";

// `188`: may a new session take a task's existing worktree? `fs`/`path` only; the caller runs git.
export { worktreeHolders, adoptionVerdict } from "../worktree-adoption.js";

// A worktree starts with no installed dependencies: detect the package manager and stop with the
// install command for the user (`135`). `fs`/`path` only.
export {
  detectPackageManager,
  installCommand,
  dependencyStatus,
  missingDependenciesNotice,
  type PackageManager,
} from "../worktree-deps.js";

// Channel-only writes for the reviewer and refactor agents (`078`) and SendMessage hand-back
// recovery. `fs`/`path` only — keeps `grep -c "node:sqlite"` on maestro-session.cjs at 0.
export {
  checkChannelWrite,
  isChannelOnlyAgent,
  CHANNEL_ONLY_AGENTS,
  type ChannelWriteVerdict,
} from "../channel-write-guard.js";
// A project fork's template name from its `agent-forks.json` record (`346`), for the drift report's
// core-agent set. `fs`/`path` only.
export {
  forkTemplateOf,
  templateNameOf,
  forkRecordRoots,
  roleOf,
  roleResolver,
  roleRoots,
  type ForkTemplateLookup,
} from "../fork-template.js";
// The write guard's attempt log (`202`): `.claude/logs/channel-write-guard.jsonl` in the main checkout.
export { logChannelWriteAttempt, channelWriteLogPath } from "../channel-write-log.js";
// Which project a hook payload is about, from any folder inside it (`190`). `fs`/`path` only.
export {
  projectRootCandidates,
  hasMaestroProject,
  checkoutRootOf,
  enclosingProjectRoot,
  gateProjectConfig,
  type GateConfig,
  hookProjectDir,
  locateSessions,
  type LocatedSession,
  type SessionLookup,
} from "../gate-project.js";

// The review summary gate (`130`; manager review `132`): imports nothing.
export {
  checkHumanReview,
  isInMaestroRun,
  cannotTellReason,
  type ReviewGateState,
  currentReviewRound,
  currentReviewStop,
  reviewFileName,
  isReviewFile,
  HUMAN_REVIEW_LABEL,
  MANAGER_REVIEW_LABEL,
  type HumanReviewVerdict,
} from "../human-review-gate.js";
export {
  normalizeHandoffLabel,
  lastHandoffLabel,
  sendMessageHandoff,
  handbackHandoff,
  hasHandbackCall,
  runProfile,
  isInterimStop,
  landedHandback,
  awaitHandback,
  HANDBACK_TOOLS,
  HANDBACK_WAIT_MS,
  HANDBACK_POLL_MS,
  isHandbackCall,
} from "../handoff-label.js";
export { handoffStatus } from "../text.js";

// The hand-back gate (`275`): refuse a bad hand-back at the PreToolUse of the call, once per wrong label and
// run (`395`: a channel path every time, capped). Pure.
export {
  judgeHandback,
  acceptedLabels,
  handbackRefusalReason,
  refusedThisRun,
  recordHandbackRefusal,
  mayRefuseAgain,
  addHandbackRefusal,
  isChannelPathLabel,
  MAX_HANDBACK_REFUSALS,
  clearHandbackRefusal,
  refusedHandbackIds,
  DELIBERATELY_UNROUTED,
  HANDBACK_REFUSAL_MARKER,
  type HandbackGateInput,
  type HandbackGateVerdict,
} from "../handback-gate.js";

// Does a final message agree with itself — report verdict vs HANDOFF line (`083`)? Read by the
// SubagentStop hook. `fs`-free. `087` adds the third issue, a route expecting a payload whose
// channel file the sender never wrote (`checkPayload`), and the payload-route helpers both the
// SubagentStart injector and the SubagentStop check use (`handoff-payload.ts`, `fs`/`path` only).
export {
  checkHandoff,
  checkRoute,
  checkPayload,
  checkBrokenTestsRefresh,
  isBlockingIssue,
  routedEdgeLabel,
  reportVerdict,
  BLOCKED_LABEL,
  type HandoffIssue,
  type HandoffIssueKind,
  type PayloadRouteRef,
} from "../handoff-check.js";
// Tolerant label matching (`198`): the one rule the route check, the payload check and the loop-back
// expectation share. Pure, `fs`-free; the `node:sqlite` grep on this bundle stays 0.
export { resolveHandoffRoute, resolvedEdgeLabel, type RouteResolution, type RouteRef } from "../handoff-route.js";
export {
  payloadRoutes,
  handoffCandidates,
  payloadRequirement,
  testHintRequirement,
  brokenTestsRefreshRequirement,
  payloadWrittenSince,
  readProjectHandoff,
  runStartedAt,
  agentRunStartedAt,
  type PayloadRoute,
} from "../handoff-payload.js";

// Interim stops awaiting their verdict (`160`). Pure.
export {
  recordInterimStop,
  clearInterimStop,
  noteDispatch,
  settleInterimStops,
  interimSettleEntry,
  INTERIM_SETTLED_KIND,
  type InterimSettlement,
} from "../interim-stop.js";
// `457`: a late hand-back read as the on-time entry it would have been. `fs` only.
export { withLateHandbacks } from "../late-handback.js";

// A resumed loop-back target gets its lane by path through the orchestrator's SendMessage, since a
// resume never receives SubagentStart's additionalContext (`088`). `fs`/`path` only.
export {
  pendingResumeDeliveries,
  recordResumeDeliveries,
  retireResumeDeliveries,
  recordPathDeliveries,
  dropPathDeliveries,
  restoreInterruptedDeliveries,
  stampLateHandback,
  lastFinishedRunAt,
  lastResumableEndAt,
  latestWorkflowHandoff,
  expectedLoopbackPayloads,
  missingLoopbackPayload,
  dropResolvedMissingPayloads,
  fallbackDeliveries,
  payloadDeliveredAfter,
  channelFileMtime,
  appendHandoffIssue,
  givenRound,
  recordGivenRound,
  resumeHandover,
  type LatestHandoff,
  type DeliveryRecord,
  type ResumeHandover,
  type ResumeHandoverInput,
} from "../resume-delivery.js";

// `300`: SubagentStart keeps its additionalContext under Claude Code's 10,000-character hook-output
// cap by moving parts to files under `<scope>/.context/<agent_id>/` (`contextDir`). `fs`/`path` only.
export {
  fitContext,
  contextBudget,
  spillPointer,
  HOOK_OUTPUT_CAP,
  CONTEXT_BUDGET,
  CONTEXT_BUDGET_MARGIN,
  CONTEXT_BUDGET_ENV,
  CONTEXT_SEPARATOR,
  type ContextPart,
  type ContextTier,
  type FitResult,
  type SpilledPart,
} from "../context-budget.js";

// Project runtime vs plugin version, semantically (`087`) — the readiness check and
// `maestro-install.js`'s downgrade refusal both ask it; the app's refreshStaleRuntime too. Pure.
export {
  compareRuntimeVersions,
  runtimeNeedsRefresh,
  pluginBehindWarning,
  type RuntimeVersionVerdict,
} from "../runtime-version.js";

// A worktree run may not write into the main checkout (`082`). `fs`/`path` only.
export { checkWorktreeWrite, MAIN_CHECKOUT_SHARED_DIRS } from "../worktree-write-guard.js";

// What a worktree holds that git does not (`163`): ignored files that would be lost at merge, and
// the git-excluded nested `.claude` directories copied into a new worktree, and (`244`) an ignored
// task file with the runtime files a worker's session needs. The git runner is injected by the CLI. `fs`/`path` only.
export {
  ignoredOnlyInWorktree,
  formatIgnoredNotice,
  provisionExcludedDirs,
  formatExcludedProvision,
  isIgnoredFile,
  provisionIgnoredTask,
  formatIgnoredTaskProvision,
  type GitRunner,
  provisionWorktreeInclude,
  formatWorktreeInclude,
  linkOnTheWay,
  plantedLinkAt,
  isLinkRefusal,
  writeFileNoFollow,
  copyFileNoFollow,
  readFileNoFollow,
} from "../worktree-footprint.js";

// `429`: the session state copied into and out of a worktree, and the session.json, pointer and clearing around it,
// never follow a link on either side.
export {
  copyStateTreeNoFollow,
  type SkippedEntry,
  mkdirNoFollow,
  removeNoFollow,
  unlinkNoFollow,
  readDirNoFollow,
  writeAtomicNoFollow,
  ensureIgnoredFolderNoFollow,
  withLinkAdvice,
  WorktreeLinkRefusal,
} from "../no-follow-fs.js";

// `387`: the stamped writes, no-follow; maestro-tasks.cjs (hand-written) delegates its writeStamped and
// stampExisting here so the docker-merge's tracker writes and the app's share one implementation. `391`: and its
// readCurrentShared, so a stale container's `done` reads the stamp's copy exactly as the epic commands do.
export { writeStamped, stampExisting, readCurrentShared } from "../shared-stamp.js";

// Landing guards (`170`): `merge` refuses unless the main checkout is on the default branch with a
// clean tracked tree (Maestro's tracker and epic state excepted), `switch-back` checks the paths a
// switch would rewrite are writable before it switches, and the merged result is verified with the
// project's configured or detected command. Git runner injected; `fs`/`path` only.
export {
  defaultBranch,
  originHeadUnsetMessage,
  currentBranch,
  MAESTRO_STATE_DIRS,
  isMaestroStatePath,
  dirtyTrackedPaths,
  untrackedPaths,
  checkTargetCheckout,
  unwritablePaths,
  pathsChangedBetween,
  switchCommandFor,
  type TargetCheckoutVerdict,
  // `173`: the merge names local changes it would overwrite, and merges the task tracker itself.
  gitTopLevel,
  trackerRelPath,
  locallyModifiedPaths,
  compareWithBranch,
  overwrittenByMerge,
  parseOverwriteError,
  formatOverwriteRefusal,
  parseTracker,
  mergeTaskTrackers,
  trackerMarksDone,
  type OverwrittenPath,
  type TrackerMap,
  // `192`: `merge` and `rebase` find the project's paths below the git top level.
  projectPrefixFor,
  // `209`: the bookkeeping `merge` commits first (status.json, .claude/epics/**, scribe-output/**).
  BOOKKEEPING_DIRS,
  isBookkeepingPath,
  bookkeepingChanges,
  bookkeepingSubject,
  // `365`: the uncommitted task-worktree lines `merge` and `docker-merge` tolerate (one definition).
  isToleratedWorktreeStatusLine,
} from "../landing-guards.js";
// `209`: `rebase` checks the files it would rewrite are writable first, and undoes a failed start.
export {
  pathsRebaseRewrites,
  checkRebaseWritable,
  snapshotForRebase,
  restoreAfterFailedRebase,
  // `402`: up to date first, uncommitted tracked changes refused before git, no discard command over them.
  rebaseAlreadyContains,
  uncommittedTrackedPaths,
  uncommittedRefusal,
  rawRebaseCommand,
  restoreCommand,
  type RebaseSnapshot,
  type RebaseRestore,
  type RebaseWriteCheck,
} from "../rebase-guard.js";
// `192`: the `landing` settings, the bounded lock wait, the auto-commit, the regeneration of
// conflicted generated files and the checks behind `land-result` and `mark-merged`.
export {
  readLandingSettings,
  isAutoCommitPath,
  waitForLocks,
  lockHolder,
  commitAutoPaths,
  undoAutoCommit,
  AUTO_COMMIT_SUBJECT,
  conflictedPaths,
  regenerateConflicts,
  undoRegeneration,
  snapshotCheckout,
  checkoutDifferences,
  isNeverCommitPath,
  setAsidePaths,
  stagedPaths,
  type HeldPaths,
  resolveCommit,
  isCommitId,
  isPullRequestUrl,
  reachableFromDefault,
  type LandingSettings,
  // `212`: the landing record's own commit, after `merge`, `mark-merged` and `finish-worker`.
  commitLandingRecord,
  landingRecordLine,
  landingRecordSubject,
  type LandingRecordCommit,
} from "../landing.js";
// `284`: the project's `landing.worktree_teardown`, run by both scripts before they remove a task worktree.
export {
  runProjectCommand,
  tearDownWorktree,
  trustedTeardownCommand,
  teardownConfigRef,
  afterFailedRemoval,
  teardownRanNote,
  type TeardownOutcome,
} from "../worktree-teardown.js";
export { teardownRunFiles } from "../teardown-run-files.js";
// `212`: `merge-plan`, the read-only report that owns the merge sequence's steps.
export { planMerge, formatMergePlan, mergeStashName, type MergePlan, type PlanStep } from "../landing-plan.js";
export {
  snapshotUserFiles,
  restoreUserFiles,
  saveUserFiles,
  changedUserFiles,
  overwrittenByGitSince,
  removedUncheckedDirs,
  type UserFiles,
} from "../landing-user-files.js";
export {
  resolveVerifyCommand,
  formatVerifyResult,
  summarizeVerifyOutput,
  type VerifyCommand,
} from "../verify-command.js";

// Durable per-project run metrics (`080`) — recorded by the SessionEnd hooks before the session
// directory is removed, read by the team-meeting evidence digest. `fs`/`path` only — keeps
// `grep -c "node:sqlite"` on maestro-session.cjs at 0.
export {
  recordSessionRun,
  recordRun,
  readMetrics,
  renderMetricsDigest,
  buildRunRecord,
  foldRun,
  compact as compactMetrics,
  recentRunsLimit,
  metricsFileFor,
  metricsDirFor,
  METRICS_DIR_NAME,
  METRICS_FILE_NAME,
  DEFAULT_RECENT_RUNS,
  type RunRecord,
  type MetricsFile,
  type Totals,
} from "../run-metrics.js";

// Deterministic session names (`113`): `maestro-<id8>` / `maestro-mgr-<id8>` recorded by the first
// /maestro or /maestro-manager entrance, applied as the session title by maestro-session-name.js,
// and preferred by the epic and claim CLIs over a passed-in name. `fs`/`path` only — keeps
// `grep -c "node:sqlite"` on maestro-session.cjs at 0.
export {
  sessionNameFor,
  isGeneratedSessionName,
  sessionProjectDir,
  entranceRoleFor,
  promptEntranceRole,
  noteEntrance,
  titleFor,
  storedName,
  storedSessionName,
  rederiveSessionName,
  type SessionNameRole,
  type SessionNamePayload,
  type StoredSessionName,
} from "../session-name.js";

// `316`: the shared atomic write (`213`), for the hand-written hook scripts. `fs`/`path` only.
export { writeAtomic } from "../runtime-helpers.js";

// Team-meeting mode — the `meeting` flag in session.json that the SubagentStart/Stop hooks and the
// write guard read to treat a meeting participant differently from a workflow agent. `fs`/`path`
// only — keeps `grep -c "node:sqlite"` on maestro-session.cjs at 0.
export {
  MEETING_DIR_NAME,
  meetingDirFor,
  readMeeting,
  meetingFor,
  withoutMeeting,
  startMeeting,
  endMeeting,
  closeMeeting,
  meetingLeftovers,
  MEETING_LEFTOVERS_KEY,
  meetingNotice,
  // Owner runs (`081`): the marker that keeps a post-meeting owner run out of workflow routing.
  OWNER_RUNS_KEY,
  OWNER_RUN_LEFTOVERS_KEY,
  readOwnerRuns,
  ownerRunFor,
  startOwnerRuns,
  endOwnerRuns,
  closeOwnerRuns,
  ownerRunLeftovers,
  ownerRunNotice,
} from "../meeting-mode.js";

// `348`: the success-path plan, the one hand-back judge, and the next action computed from them,
// for maestro-task-status.cjs (plan, plan-step, next), maestro-set-session-workflow.cjs (records the
// plan), the stop hook (judge, settled runs) and maestro-next-action.js (UserPromptSubmit).
export {
  PLAN_STEP_STATUSES,
  isStepFinished,
  isMarkTaskDoneLabel,
  isPlanStepStatus,
  planOf,
  buildPlan,
  rerecordPlan,
  planForWorkflow,
  setPlanStep,
  resetFrom,
  renderPlan,
  unfinishedSteps,
  advancePlan,
  agentStepIndexes,
  channelRound,
} from "../plan.js";
export { judgeReport, handbackRoute, recordedWorkflow } from "../handback-judge.js";
export {
  runKey,
  isRunSettled,
  dispatchedAgentType,
  runStartAt,
  settleHandback,
  nextAction,
  edgeCommand,
  parseReportEnvelopes,
  mergeSettledWrite,
} from "../next-action.js";

// `407`: the one reading of the Docker worker marker, for the plugin scripts that load this bundle.
export { isContainerWorker } from "../docker-worker.js";

// `425`: the skills a run loaded, read from its transcript by the stop hook (maestro-subagent-log.js).
export { loadedSkillsFromTranscript, awaitLoadedSkills } from "../loaded-skills.js";
