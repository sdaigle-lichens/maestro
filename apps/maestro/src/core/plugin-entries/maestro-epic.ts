// Bundle entry for plugins/maestro/scripts/lib/maestro-epic.cjs.
//
// Backs the `maestro-epic.cjs` CLI the orchestrator's done step, the `maestro-manager` skill and
// `to-maestro-tasks` invoke. `epics.ts` reaches only `tasks.ts`, `claims.ts`, `worktree.ts` and
// `session-paths.ts`, all `fs`/`path` only, so this bundle never pulls in `node:sqlite`.
// `132` adds the manager review request and verdict (and `human-review-gate.ts`, which imports
// nothing); `maestro-human-review-gate.js` requires `epicOfTask`/`readEpicState` from here to learn
// the manager's name. `epic-boundary.ts` adds `node:child_process` for its read-only git calls:
// a built-in, so it stays external and the bundle still runs under bare node.

// `355`: `ready`'s "image state unknown" line when the launcher's image check cannot answer.
export { unknownImageCheck } from "../worker-image-record.js";

// `420`: the test record of a task in no epic, read and written by maestro-task-status.cjs tested and merge.
export {
  LONE_TEST_RECORD_REL,
  loneTestRecordPath,
  readLoneTestRecord,
  recordLoneTestRecord,
} from "../lone-test-record.js";

// `339`: the pinned finish-worker treats a task folder holding only these OS junk files like a missing one.
export { OS_JUNK_FILES } from "../worktree-footprint.js";

export {
  EPICS_DIR,
  // `235`: a manager scope is an epic slug or a task scope `task:<NNN>`.
  MANAGED_TASKS_DIR,
  isTaskScope,
  isValidScope,
  canonicalScope,
  taskScopeNumber,
  taskScopeFor,
  scopeOfTask,
  taskScopeOfTask,
  resolveScopeTask,
  openTaskScope,
  listTaskScopes,
  listManagerScopes,
  isValidEpicSlug,
  epicDirFor,
  readEpicState,
  createEpic,
  listEpics,
  listEpicSummaries,
  setManager,
  addWorker,
  currentLaunchSettings,
  recordedManagerApproval,
  managerApprovalForTask,
  recordedWorker,
  activeWorkerOfTask,
  launchPane,
  mergeRuntimeOf,
  isHostTaskWorker,
  epicSlugForTask,
  userApprovedMerge,
  epicStateLoose,
  readTestRecord,
  recordTestRecord,
  testRecordGoesToFile,
  mergeTurnOf,
  staleEpicStateMessage,
  claimMergeTurn,
  releaseMergeTurn,
  suiteAttemptsOf,
  suiteRouteOf,
  recordSuiteFailure,
  approvalsInManagerForTask,
  approvalRouteForTask,
  markManagerUnreachable,
  clearManagerUnreachable,
  approvalRequestBody,
  approvalRequestWords,
  finishWorker,
  removeWorker,
  removeLandedTaskModules,
  linkTasks,
  unlinkTasks,
  epicOfTask,
  epicOfTaskStrict,
  taskStatusOf,
  taskClaimName,
  writeReport,
  reportCommandFor,
  checkNoteRoute,
  writeNote,
  openManagerPlan,
  formatOpenManagerPlan,
  openPolicyFor,
  // `252`: the epic's post-mortem items.
  POST_MORTEM_DECISIONS,
  POST_MORTEM_PRIORITIES,
  isPostMortemDecision,
  isPostMortemPriority,
  recordPostMortemItem,
  recordPostMortemForTask,
  reviewPostMortem,
  formatPostMortemReview,
  decidePostMortem,
  // `371`: the full item, and the end boundary's archive of decided items.
  showPostMortem,
  formatPostMortemShow,
  archivePostMortem,
  POST_MORTEM_ARCHIVE_FILE,
  isManagerSessionLive,
  acknowledgeReport,
  MANAGER_REDIRECT_CAP,
  REVIEW_VERDICTS,
  isReviewVerdict,
  reviewHistory,
  writeReviewRequest,
  recordReviewVerdict,
  writeQuestion,
  writeQuestionText,
  // `355`: the launcher's record of a launch it refused before the container started.
  writeLaunchFailed,
  launchFailedText,
  recordAnswer,
  questionStatus,
  questionsGoToManager,
  questionDeliveryWords,
  acknowledgeMergeRequestReports,
  unacknowledgedReports,
  showEpic,
  formatEpic,
  foldFactsFor,
  formatInboxEntry,
  formatInboxEntryWithBody,
  DEFAULT_SPAWN_CAP,
  workerNameFor,
  launchCommandFor,
  readyTasks,
  formatReady,
  // `355`: whether `ready` asks the launcher's read-only image check.
  readyNeedsImageCheck,
  MANAGER_MESSAGE_MARKER,
  isValidPaneId,
  inboxPointer,
  newInboxAnnouncements,
  newInboxViews,
  waitingInboxViews,
  watchEndLine,
  waitingInboxCount,
  deliveryWords,
  reviewDeliveryWords,
  WATCH_MAX_SECONDS,
  WATCH_DEFAULT_SECONDS,
  WATCH_DEFAULT_INTERVAL_SECONDS,
} from "../epics.js";

// `181`: the gate's pure rule (a worker's RECORDED manager_approval wins over the live config).
export { addOpenClosedManagerAlways } from "../config.js";

// `249`: the blocked-channels record a manager writes with `channel-blocked` (`fs`/`path`/`os` only).
export {
  recordChannelsBlocked,
  clearChannelsBlocked,
  readChannelsBlocked,
  CHANNELS_BLOCKED_FILE,
} from "../manager-channels.js";

export { gateManagerApproval } from "../human-review-gate.js";

// `250`: the worker-question gate hook's rule (refuse a non-approval question in a covered worker).
// `342`: `questionGateDenial` files each question once (a re-ask returns its waiting id) and words the deny.
export {
  checkWorkerQuestion,
  workerQuestionRefusal,
  filedQuestionsReason,
  partlyFiledQuestionsReason,
  step1ManagerQuestionNote,
} from "../worker-question-gate.js";
// `398`: the worker's task (from MAESTRO_WORKER_BRANCH) and coverage before its claim, shared by the Step 1
// line and the worker-question hook.
export { workerTaskFromBranch, workerCoverage } from "../worker-coverage.js";
export { fileWorkerQuestions, questionGateDenial } from "../worker-question-filing.js";

// `266`: the manager question gate hook's rule, the session lookup and the setting's reader.
export { checkManagerQuestion, managerQuestionRefusal, MANAGER_QUESTION_MARKER } from "../manager-question-gate.js";
export { epicOfManagerSession } from "../epics.js";
export { resolveManagerPlainQuestions } from "../config.js";

// `446`: the session-name hook's SessionStart reminder to call watch_epic, and the manager's compaction flag
// the epic channel server prints.
export {
  managerWatchReminder,
  managerReminderScope,
  managerReminderText,
  MANAGER_REMINDER_SOURCES,
  type ManagerReminderInput,
} from "../manager-watch-reminder.js";
export { MANAGER_AUTOCOMPACT, MANAGER_AUTOCOMPACT_ARGS, MANAGER_AUTOCOMPACT_FLAG } from "../manager-channels.js";

// `394`: the manager's herdr resume command (the session-name hook runs the calls in a detached child).
export {
  HERDR_RESUME_SOURCE,
  HERDR_RESUME_MAX_ATTEMPTS,
  HERDR_RESUME_CALL_TIMEOUT_MS,
  HERDR_RESUME_RECORD,
  herdrResumeCalls,
  herdrResumeRecordPath,
  readHerdrResumeRecord,
  planManagerHerdrResume,
  claimHerdrResumeAttempt,
  runHerdrResumeCalls,
  finishHerdrResumeAttempt,
  type HerdrResumeRecord,
  type HerdrResumePlan,
  type HerdrResumeInput,
} from "../manager-herdr-resume.js";

// `176`: the CLI words its output for a containerized worker (see `deliveryWords`).
export { isContainerWorker, mergeTurnInstall, refreshRuntimeWords, WORKER_BASE_ENV } from "../worker-runtime.js";

// `287`: `finish-worker` removes a Docker worker's compose services with their volumes (runner injected).
export { parseWorkerServices, servicesProjectName } from "../worker-services-config.js";
export { removeWorkerServices, formatServicesRemoval } from "../worker-services.js";

export { runEpicBoundary, formatBoundary, recordEpicBase } from "../epic-boundary.js";

// `170`: `report` refuses a done report that names no commit on the task's branch. The git runner
// is injected by the CLI; `fs`/`path` only.
export {
  checkReportCommit,
  shaCandidates,
  declaresDone,
  isMergeRequestReport,
  type ReportCommitVerdict,
  // `365`: a merge request and a merge approval request need a committed task worktree.
  checkTaskWorktreeCommitted,
  type TaskWorktreeVerdict,
} from "../landing-guards.js";
// `212`: `finish-worker` commits its own epic state on its own, like the landing record.
export { commitLandingRecord, landingRecordLine, type LandingRecordCommit } from "../landing.js";

// `221`: the manager's typed message to a containerized worker (a verdict, a merge outcome).
export {
  deliverToWorker,
  approvalDecisionMessage,
  deliveryReport,
  managerMessageLine,
  verdictMessage,
  answerMessage,
  mergeOutcomeMessage,
  mergeOutcomeNotifiesWorker,
  herdrPaneRunner,
  // `280`: `close-worker` closes a merged Docker worker's recorded pane.
  closeWorkerPane,
  closeReport,
  // `330`: the facts the pinned, sandbox-exempt `finish-worker` checks before it removes a worktree.
  exemptFinishCheck,
  hostLaunchDisagreement,
  // `326`: `send` types the manager's own message into a Docker worker's recorded pane.
  sendToWorker,
  sendReport,
  withoutManagerMarker,
} from "../worker-delivery.js";

// `177`: manager approval. The epic CLI's approve / approval-escalate / approval-check commands and
// the human-review gate hook (and its AskUserQuestion recorder) read and write approval records.
// `fs`/`path`/`crypto` only, so this bundle stays free of `node:sqlite`.
export {
  APPROVAL_STOPS,
  ESCALATION_REASONS,
  ESCALATION_TEXT,
  resolveManagerApproval,
  managerApprovalApplies,
  approvalsDir,
  normalizeStop,
  projectKeyFor,
  approvalFile,
  findApproval,
  checkApproval,
  sameCommit,
  approveStop,
  escalateStop,
  recordUserAnswer,
  readPendingEscalation,
  // `386`: the numbered record files, read newest-only (approval-record-files.ts).
  readPendingEscalationState,
  readApprovalState,
  approvalRecordsFolder,
  escalationRecordsFolder,
  OLDER_HOST_REASON,
  classifyEscalation,
  AFFECTED_GREEN,
  classifyGitOperation,
  isConfigSurface,
  isEscalationReason,
  escalationMarker,
  parseEscalationAnswer,
  parseEscalationAnswers,
  approvalGuidance,
  // `194`: approvals answered by the user in the manager session.
  resolveApprovalsInManager,
  approvalRoute,
  keysDir,
  ensureSigningKey,
  verifyApprovalSignature,
  stopCommitFor,
  noStopCommitReason,
  questionNamesCommit,
  isEscalationQuestion,
  prefilledMarkedAnswer,
  classifyApprovalPrompt,
  // `410`: the merge turn's hand-over records the worker's commit approval.
  handOverCommitApproval,
  handOverManagerLine,
  handOverWorkerLead,
  plainMergeTurnHandOver,
} from "../manager-approval.js";

// `288`: what a merge may trust: the launch record, the test record, host-run files, failure routing.
export {
  LAUNCHES_DIR_ENV,
  launchesDir,
  writeLaunchRecord,
  readLaunchRecord,
  resolveMergeRuntime,
  parseTestRecord,
  isBookkeepingMove,
  isStampOnlyChange,
  movedOutsideBookkeeping,
  classifyHostRun,
  hookFilesFromSettings,
  planTrust,
  planHostVerify,
  decideFailure,
  isFailureKind,
  FAILURE_KINDS,
} from "../merge-trust.js";

// `194`: the approval guard hook's judgement (`maestro-approval-guard.js`).
// `187`: and which landing stops (`git commit`, `git merge`) a call would carry out.
export {
  approvalGuardHit,
  approvalGuardReason,
  lastScriptRefusal,
  renamedManagerHint,
  containerProtections,
  landingStops,
  landingRefusalNote,
  textChecksNote,
} from "../approval-guard.js";
// `297`: the one merge judged as a commit stop, a Docker worker's in its merge turn (`315`: a host worker's too).
export { handedMergeCommand, judgeHandedMerge, mergeTurnSteps } from "../merge-turn-gate.js";
export { mainCheckoutRoot, worktreePathFor } from "../worktree.js";
// `373`: the approval commands' output repeats the command that prints the approval stop's instructions.
export { stopCommand } from "../stop-instructions.js";
