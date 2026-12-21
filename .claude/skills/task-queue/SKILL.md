---
name: task-queue
description: "The Maestro task queue: numbered prompt files in .claude/maestro-tasks/, the blockedBy cascade and status.json, the TaskCreate validation hook, and claims. Use when working on /to-maestro-tasks, /maestro-tasks or the hook, a task won't unblock, closes disagree, or two sessions may grab one task."
metadata:
  type: concept-skill
  version: "5.34"
  last-update: a82be53fa1861ddfe46e7795e4a00bfe8fdbf852
---

# Task queue

A queue of ready-to-run prompts that `/to-maestro-tasks` writes under
`<project>/.claude/maestro-tasks/`, one numbered markdown file per vertical slice
(`001-verify-workflow-canvas-interactions.md`). The Maestro orchestrator picks them up, classifies
each, and runs it; the desktop app's `/maestro-tasks` route shows the same queue.

The files are workflow-agnostic prompts — a title, what to build, and acceptance criteria — not
instructions to a specific agent. Classification is the orchestrator's job at run time. `status.json`
in the same directory holds `{ status, blockedBy }` per file; `blockedBy` is parsed out of the task
file and cascades, so closing one task can make several ready at once — see
[Task files and the cascade](sub-concepts/task-files.md).

## Two implementations that must agree

`apps/maestro/src/core/tasks.ts` (the app) and `plugins/maestro/scripts/lib/maestro-tasks.cjs` (the
orchestrator) both implement the cascade. **`maestro-tasks.cjs` is the one lib file that is NOT
generated** — it has no `plugin-entries/` source, and is hand-maintained in sync with `tasks.ts`
precisely so a close from the UI and one from the orchestrator cannot disagree about which tasks are
ready. Changing the cascade in one place and not the other is the failure mode this arrangement
exists to prevent.

**A second pair, added by `066`, does the same for claims** — `claims.ts` against hand-written logic
inside `maestro-task-status.cjs`; see [Claims](sub-concepts/task-claims.md).

## The validation hook

`maestro-validate-tasks.js` is a `PostToolUse` hook on `TaskCreate` that checks each created task
against the selected workflow's success path and warns — **always non-blocking, always advisory** —
on a mismatch or a skipped step. See [TaskCreate validation](sub-concepts/task-validation.md).

## Files

| File | Role |
| --- | --- |
| `<project>/.claude/maestro-tasks/NNN-*.md` | The prompts. |
| `<project>/.claude/maestro-tasks/status.json` | Status + `blockedBy` per file. |
| `<project>/.claude/maestro-tasks/views/` | Generated plan pages (`.html`, `157`), not tasks. Listers read only the `.md` files directly in `maestro-tasks/`, so a page here is never listed; no hook removes the folder. |
| `<project>/.claude/maestro-tasks/notes/` | Worker side files (reports, timings, notes about a task) (`196`). Not tasks: a folder keeps them out of the queue, and `withoutSideFiles` drops a same-numbered file with no `## Acceptance criteria`. |
| `apps/maestro/src/core/tasks.ts` | `tasksDirFor`, `parseBlockedBy`, `listTasks`, `closeTask`, `deleteTask`, `extractPostMortemSection` (cut by the shared `sectionOf`, also used by `parseBlockedBy`), `setTaskEpic`, `readTaskTracker`, `readTaskTrackerStrict` (`303`: the reader `of` alone uses; it reports a missing or unparseable tracker), `tailTasks` (the live-update tail), `withoutSideFiles` (`196`, twin in `maestro-tasks.cjs`). |
| `<project>/.claude/postmortems.log` | Committed history of deleted tickets' `## Post-Mortem` sections. |
| `plugins/maestro/scripts/lib/maestro-tasks.cjs` | Hand-maintained twin. `191`: its stamp helpers (`stampName`, `stampExisting`, the fresh check) twin `shared-stamp.ts`; `assertFreshStatus` refuses a container's stale tracker, and a task file whose `## Blocked by` disagrees with the tracker. `200`: `appendPostMortem` (twin of `tasks.ts`'s), which re-stamps the file it wrote. |
| `apps/maestro/src/core/shared-stamp.ts` | `191`: `writeStamped`, `stampExisting`, `stampSharedFiles` (the launcher stamps the tracker, each epic's `state.json` and, `200`, every task body before a container starts; `stampTaskBodies`, `taskBodyFiles`, `assertFreshTaskBodies`), `isFreshShared`, `assertFreshShared`, `staleSharedMessage`, `sha256` (`307`: the one hex SHA-256 helper; `install.ts`, `handoff-sync.ts`, `report-sync.ts` and, `308`, `agent-fork-record.ts`'s `hashAgentBody` import it). A writer leaves an empty file `<name>.<sha256-20>` in a git-ignored `.stamps/` folder (that folder's own `.gitignore` holds `*`). Twin: `maestro-tasks.cjs`; `test/core/shared-stamp-191.test.ts` compares the names. Used by `tasks.ts` and `epics.ts`. |
| `apps/maestro/src/core/claims.ts` | `claimTask`, `releaseTask`, `readClaims`, `isSessionLive`, `ensureClaimsDir`, `claimSessionName`, `deleteClaimIfAny` (`066`); `tasks.ts` re-exports `claimTask`/`releaseTask`/`claimsDirFor`. |
| `apps/maestro/src/core/session-heartbeat.ts` | `141`: `heartbeatVerdict` (the liveness rule `isSessionLive` applies first), `heartbeatTick` and the process probes behind the detached watcher that `plugins/maestro/scripts/maestro-session-heartbeat.js` (SessionStart) spawns. See [Claims](sub-concepts/task-claims.md#the-session-heartbeat-141). |
| `<project>/.claude/maestro-tasks/claims/` | Per-task claim files (`066`); git-ignored, deleted on uninstall. |
| `<project>/.claude/maestro-tasks/views/` | Generated HTML plan pages (`172`); git-ignored by the committed-mode `# Maestro` block, regenerated on demand, never committed. |
| `apps/maestro/src/core/manager-approval.ts` | `194`: `approvalRoute` (`manager-judges` / `ask-manager` / `ask-here`), `resolveApprovalsInManager`, the signed approval records (`signingPayload`, `findApproval`, `checkApproval`) and `recordUserAnswer`; `approvalsDir` (`MAESTRO_APPROVALS_DIR` override). See [User-answered approvals](sub-concepts/epics.md#user-answered-approvals-194). |
| `apps/maestro/src/core/manager-channels.ts` | `249`: `installedMaestroMarketplace` (the plugin's marketplace from the install, or null), `channelFlagFor`, and the blocked-channels record (`readChannelsBlocked`, `CHANNELS_BLOCKED_FILE`). See the channel-flag bullet in `maestro-architecture`. |
| `apps/maestro/src/core/approval-guard.ts` | `194`: the approval guard's decision logic (`ApprovalGuardHit`: `key`, `recorder`, `record`, `command`). `231`: `containerProtections` (the guard's own check that the container's protections hold) turns the text checks off; the path checks stay on. `241`: `renamedManagerHint` adds the renamed-manager hint to a refused `approve`/`approval-escalate` (command hit only); it never authorises. `237`: it returns `failed` (`approvals` or `key`, or none) with a reason, and `textChecksNote`/`approvalGuardReason` append the reason to a refusal given while the text checks are on in a container, so a mis-detected container can be told from a real refusal. |
| `apps/maestro/src/core/shell-commands.ts` | `194`: the Bash command matching the approval guard uses to spot a write to the approval records or key. |
| `plugins/maestro/scripts/maestro-approval-guard.js` | `194`: `PreToolUse` hook (`Write\|Edit\|MultiEdit\|NotebookEdit\|Bash\|Monitor\|REPL`) denying a session's touch of the approval records and signing key; exempt from the plugin-copy stand-down (see `installing-maestro`'s hook-arbitration). `200`: when `lib/maestro-epic.cjs` cannot load, `git commit`/`git merge` through a shell tool is asked, never allowed. |
| `apps/maestro/src/core/epics.ts` (task scopes, `235`) | `openTaskScope` (`manage-task`) opens a task in no epic as the scope `task:<NNN>`, state in `<main>/.claude/managed-tasks/<NNN>/`; `canonicalScope` maps `task:1`, `task:01` and `task:000001` to the opened folder; `listTaskScopes`, and `listManagerScopes` = epics then task scopes (`listEpics` stays epics-only); `EpicState.task` is set for task scopes only. |
| `apps/maestro/src/core/epics.ts` | Epic state, membership (`setTaskEpic` writes the tracker's `epic` field) and the report inbox (`084`), cross-epic notes and dependencies (`085`), the manager's spawn list `readyTasks` (`125`); `176`: the `watch` pointer lines (`newInboxAnnouncements`, `inboxPointer`), the containerized wording (`deliveryWords`, `reviewDeliveryWords`) and `MANAGER_MESSAGE_MARKER`; shipped as generated `lib/maestro-epic.cjs` behind `scripts/maestro-epic.cjs`. `173`: review ids (`mNNN`) are allocated from the log plus the inbox and claimed by an exclusive `inbox/mNNN-<task>.md` file, as report ids are. `221`: a container whose `state.json` is behind the host's no longer refuses a worker's write — see [Stale container view](#stale-container-view-221). `245`: `state.manager` also records the creating session's `session_id` (`setManager` keeps the recorded id on a rename), a note written with `--needs-reply` carries `needs_reply` (header line `Needs reply: yes`; `watch` and `inboxPointer` mark it), `openManagerPlan` (resume `claude --resume <id>` when an id is recorded, else a fresh `/maestro-manager <slug>`, launched from the main checkout; throws when the manager is live) with `formatOpenManagerPlan`, and `openPolicyFor` (`never` / `open` / `ask`, from the `open_closed_managers` config). The `maestro-epic` entry also re-exports `addOpenClosedManagerAlways` and `isManagerSessionLive`. `246`: `newInboxViews` (fresh entries for a poll, deduplicated through a `seen` set) and `waitingInboxViews` (every waiting entry, oldest first, with its file path) are the structured views the doorbell server uses; `newInboxAnnouncements` is built on `newInboxViews`. `266`: `epicOfManagerSession` (the epic whose recorded `manager.session_id` is the session, matched on the id and never the name, so a renamed manager is still found; the manager question gate's lookup). `238`: `activeWorkerOfTask` (the task's recorded, unfinished worker as `{ epic, name }`, else null; while it is non-null the host `merge` keeps the task worktree, and `finish-worker` removes it) and `launchPane` (the pane a launcher records: `--pane`, else `HERDR_PANE_ID`, for a first launch and a resume alike, so a worker relaunched in a new tab records its new pane). `281`: `EpicReadyView.brokenWorktrees` (the epic's own task folders from `brokenRegistrations`, matched by `task-NNN` branch), which `formatReady` prints with the recovery commands. `288`: the state fields `merge_turn`, `tested`, `suite_attempts` and `suite_routes`, with `claimMergeTurn`/`releaseMergeTurn`/`mergeTurnOf`, `recordTestRecord`/`readTestRecord`, `recordSuiteFailure`/`suiteRouteOf`, `mergeRuntimeOf`, `epicSlugForTask` and `userApprovedMerge` (see [Landing](sub-concepts/landing.md)). The tracker's `epic` field is the worker's to erase, so the two lookups fall back to every epic's recorded workers. `338` (fewer relay turns): `recordReviewVerdict` takes `VerdictOptions` (`note`, `requireNote`; on the host CLI a redirect or escalate without `--note <file>` is refused and nothing recorded) and stores the note as `EpicVerdictEntry.note`; `questionStatus(root, task, id?)` picks one of several open questions; `approvalRequestBody` takes `file` (the round's evidence path); `formatInboxEntryWithBody` is what `reports` prints: a file of at most `INBOX_BODY_MAX_LINES` (30) lines and `INBOX_BODY_MAX_CHARS` (1500) characters inline under its line, else a read-the-file line, which names the cap hit (lines or characters). `342`: `writeReport` refuses an empty or whitespace-only body (no report written). `writeQuestionText` files a worker question straight into the inbox under a `- Question key:` header, with no notes/ file; `orphanInboxEntries` reads that header as the source. |
| `apps/maestro/src/core/merge-trust.ts` | `288`: what a merge may trust (`planTrust`, `classifyHostRun`, `decideFailure`, `resolveMergeRuntime`, the launch records the host launcher writes outside every container mount). `fs`/`path` only; also imported by `manager-approval.ts`. See [Landing](sub-concepts/landing.md). |
| `apps/maestro/src/core/merge-turn-gate.ts` | `297`: the one merge the landing gate judges as a commit stop, a recorded worker's merge of the handed commit in its merge turn, Docker or host since `315` (`parseHandedMerge`, `decideHandedMerge`, `judgeHandedMerge`), and `mergeTurnSteps`, the order the `merge-turn` message prints. The git runner is injected; `fs`/`path` only. Used by `maestro-approval-guard.js` and `maestro-epic.cjs`. See [Landing](sub-concepts/landing.md) and `guard-design`. |
| `apps/maestro/src/core/epic-boundary.ts` | `158`'s `boundary` command: whether an epic's start or end skills are due, the once-only claim, and the scope file; its git calls are read-only. `210`: the base is also recorded on an epic task's first claim, and an end scope with no base uses the merged tasks' landing commits. `173`: the end check counts unacknowledged inbox files by handle, including ones the log no longer lists. See [Epics](sub-concepts/epics.md#epic-boundaries-boundary-158). |
| `<project>/.claude/epics/<slug>/` | `EPIC.md`, `state.json`, `inbox/rNNN-<task>.md` (`084`), `inbox/nNNN-from-<epic>.md` (`085`), `inbox/mNNN-<task>.md` (`132`), `inbox/qNNN-<task>.md` (`250`), `inbox/fNNN-<task>.md` (`355`), `.answers/<id>-<task>.json` (`250`, git-ignored), `.verdicts/<id>-<task>.json` (`221`, git-ignored copies of recorded verdicts; the log stays the record), `post-mortem.json` (`252`: the epic's post-mortem items, written only through `maestro-epic.cjs post-mortem-add|review|decide`). |
| `plugins/maestro/skills/maestro-manager/` | The published skill that runs one epic and resumes after restarts (`084`); spawns workers in herdr tabs from `ready` (`125`). |
| `plugins/maestro/skills/maestro-install/references/herdr.md` | The user-facing herdr setup guide the manager's fallback points to (`125`). |
| `apps/maestro/src/core/worker-runtime.ts` | `175`: `resolveWorkerRuntime` (`worker_runtime`), `dockerLaunchCommandFor`, the read-only mount list, `filterSettingsLocal`, the token reader and the image tag inputs. `184`: `containerSettingsOverride(worktreePath)` (the `--settings` JSON the container's claude starts with: Bash sandbox off, worktree added to `additionalDirectories`), `liftReadBlock` (`186`: the settings copy without the read block; a `true` in any scope wins, so the key is removed, not overridden), `TAG_INPUTS_LABEL`/`tagInputsLabelValue` (tag inputs recorded on the image) and `diffTagInputs`/`missingImageMessage` (a missing image names what changed since the project's newest labelled one). `176`: user-scope plugins baked into the image (`userSettingsJsonFor`), `imagePluginProbe`/`parseProbeOutput`/`missingPluginMessage`, `isContainerWorker`. `179`: `detectToolchain` (package manager, playwright browsers, apt from `verify_command`), `packageManagerInstall`, `refreshRuntimeWords` (the host-only refresh wording). `180`: `isMarketplaceExcluded` (no `.claude/epics` or `.claude/managed-tasks` in the image), `PROJECT_LABEL`/`projectLabelFor`, `planPrune`/`formatPrune` (now `worker-prune-plan.ts`, `368`). Plans and writes the build context; spawns nothing. `189`: `GIT_WRITABLE_PATHS` and `GIT_REQUIRED_DIRS` (the writable git directories over the read-only `.git`), `WORKER_BASE_ENV` (`MAESTRO_WORKER_BASE`). `220`: `WORKER_INSTALL_FOLLOWS_ENV` (`MAESTRO_WORKER_INSTALL_FOLLOWS`, set on the prepare step only). `188`: `workerTranscriptDir`, `containerTranscriptDir`, `resumableSession` and `removeWorkerTranscripts` (the kept conversation folder); `workerRunArgs` takes `resumeSessionId`. `resumeCommandFor` lives in `epics.ts`. `191`: `REF_GUARD_READONLY_PATHS` (`.git/packed-refs`, and the default branch's loose ref file when it exists), `refGuardScript` and `installRefGuard` (the `reference-transaction` hook the launcher writes into the host hooks directory, rejecting a container's ref update except its own `task-NNN`), `WORKER_BRANCH_ENV` (`MAESTRO_WORKER_BRANCH`). `199`: `REF_GUARD_LOCK_NOTE` (printed once per launch) and the `aborted` branch of `refGuardScript` that removes leftover pseudo-ref files. `281`: `.git/worktrees` is mounted read-only and only the worker's own admin directory (`worktreeAdminDir`, trusted only when its name and its `gitdir` back-pointer both match the worktree) writable over it, so a container cannot prune, remove or move a sibling's registration; `workerMounts` takes `worktreeAdmin` and `agentFree` (a prepare or install step with no agent may keep the folder writable while the own entry does not exist yet); `256`: `SHARED_WRITABLE_DIRS` (the whole-folder writable shares over the read-only repo root) and `WORKER_WORKTREE_ENV` (`MAESTRO_WORKER_WORKTREE`). `285`: worker secrets (`worker_env_file`, `worker_credentials`), checked by `checkWorkerSecrets` at every `run` and resume before docker is touched; see `workers-and-landing`. See [Epics](sub-concepts/epics.md), "The docker runtime (`175`)" and "Docker worker safety (`191`)". |
| `plugins/maestro/scripts/maestro-worker-runtime.cjs` | `175`: the `image`, `run` and `prune` CLI, the one place that spawns `docker`, `claude` or `git` for the container runtime. Copied into projects as `.claude/scripts/maestro-worker-runtime.cjs`. `176`: `run` probes the image for each enabled plugin and refuses one that lacks it. `180`: `prune [--dry-run]` removes stopped worker containers and this project's labelled superseded images (exit 1 on a refused removal or failed query). `282`: the `image` command prunes this project's superseded images after a successful build, never the shared build cache (`prune --build-cache` clears it). |
| `plugins/maestro/scripts/maestro-epic-channel.cjs` | `246`: the epic doorbell, a stdio channel MCP server (no dependencies) started by `plugins/maestro/.mcp.json`. One tool, `watch_epic`; polls the epic inbox and sends one event per unacknowledged entry (ids and path only). Plugin-only, never copied into a project. See maestro-architecture. |
| `apps/maestro/src/core/worker-question-gate.ts` | `250`: `checkWorkerQuestion`, the rule behind the question gate (approval stops allowed, any other question refused for a covered worker). Coverage is `questionsGoToManager` in `epics.ts`. `338`: the gate hook files each refused question for the manager (`fileWorkerQuestions`, `worker-question-filing.ts`) and denies with `filedQuestionsReason`, so the worker only waits; a filing failure keeps the plain refusal. |
| `plugins/maestro/scripts/maestro-manager-question-gate.js` | `266`: `PreToolUse` hook, matcher `AskUserQuestion`. With `manager_plain_questions` on, refuses an epic manager's menu question and asks it to use plain marked text; the approval-escalation question stays a menu. Registered from `hooks.json` and by the install; the plugin copy stands down when the project registers it. |
| `plugins/maestro/scripts/maestro-worker-question-gate.js` | `250`: `PreToolUse` hook, matcher `AskUserQuestion`. Registered from `hooks.json` and by the install; the plugin copy stands down when the project registers it. |
| `plugins/maestro/scripts/maestro-validate-tasks.js` | The `PostToolUse` hook. |
| `plugins/maestro/scripts/maestro-task-status.cjs` | Status CLI (`sync`, `done`, `claim`, `release`, `worktree` (`074`; `188`: adopts the task's existing registered worktree when no live session holds it, see `worktree-adoption.ts`; `196`: starts from `origin/task-NNN` when only that ref exists, prints the base, never fetches; `184`: always creates one for an epic task or a containerized worker, else only when another live session is active; `186`: in a container an empty mount point at the path is accepted, created with `--no-track`; `244`: an ignored task file is copied in with the ignored `.claude` runtime, not refused, see [task-claims](sub-concepts/task-claims.md#ignored-task-file-and-runtime-244)), `freeform-check` (`098`: the worktree decision for a freeform run with no task file; sees live freeform sessions via session.json, not claims; `103`: with another live session it creates a `freeform-<id>` worktree, and `merge` accepts that branch name), `282`: landing cleanup (a refused `.git/config.lock` stop, a clean worktree's ignored files deleted before removal, a landed task's container `node_modules` removed by mark), see [Landing cleanup](sub-concepts/task-claims.md#landing-cleanup-282). `merge` (`076`), `mark-merged <task>` (`146`: clears a done task's `unmerged` flag after a hand merge; `210`: also removes the task's worktree and branch via the clean-up `merge` uses); `done` for a worktree task sets `unmerged` and prints a "done but NOT merged" notice, see [Task files](sub-concepts/task-files.md)); `170`: `merge` refuses unless the main checkout is on the default branch (`origin/HEAD`, never a guessed main or master; unset, it refuses and names `git remote set-head origin --auto` or `git remote set-head origin <branch>`, `182`) with no tracked changes outside Maestro's state, runs without a worktree, and prints a `VERIFY` line after merging; `switch-back` returns the main checkout to the default branch (`origin/HEAD`, same refusal) with `!` hand-offs, see [Finishing](sub-concepts/task-claims.md#finishing-a-worktree-task-076)). When every conflicting file on `merge` is a generated plugin lib or its tracked `.claude/scripts/lib` mirror, it names the resolution (resolve `src/core`, run `pnpm refresh:runtime` to rebuild the libs and copy them over the mirrors, run `parity.test.ts`, commit, merge again) instead of leaving a hand-merge of bundle text; if any other file also conflicts it prints no hint (`082`). `083` added: `plan`/`plan-step`/`plan-show` (the orchestrator's success-path tracker in session.json for when TaskCreate is unavailable — `done` refuses while a recorded plan has an unfinished step; `359`: a re-recorded `plan` keeps each matching step's done or skipped status (see maestro-architecture, the plan bullet), `343`: `plan` refuses a `mark-task-done` label, which is the `done` command itself and never a plan step, and `done` and `plan-show` skip one left in an older plan), `handoff-issues` (prints and clears the SubagentStop hook's verdict/HANDOFF findings), and to `merge`: a dirty-worktree refusal also prints the worktree path and a suggested commit (the user approves it; never auto-committed), a refusal listing untracked main-checkout files that collide with the branch (each marked identical-to-branch or different), and a `SANDBOX-BLOCKED` report with the exact `!` command when git cannot write into the main checkout. `163`: `merge` also refuses while ignored paths exist only in the worktree (`--accept-ignored` waives it), `done` prints that list, and `worktree`/`freeform-check` copy git-excluded nested `.claude` directories in. `173`: `merge` reads `done` from the branch's own tracker (a task committed on its branch in the main checkout), merges `status.json` itself, resolves a conflict in that file alone, and refuses on any other locally modified file the merge would overwrite (named, identical or different, with the resolving command; nothing discarded). It also keeps the set-aside tracker in a backup file in the git directory, re-applies it right after the merge, and refuses while an earlier merge's backup is still on disk; never copy that backup over the tracker (see [Finishing](sub-concepts/task-claims.md#finishing-a-worktree-task-076)). `189`: in a container `merge` and `switch-back` refuse before any git call and print the host command (`refuseInContainer`, `hostCommand`); `worktree` starts from `MAESTRO_WORKER_BASE`. `200`: `post-mortem <task> --file <bullets.md>` appends to `## Post-Mortem` and re-stamps the task file; the exit hook after `merge`, `switch-back`, `rebase`, `mark-merged` and `land-result` runs `stampSharedFiles` (epic `state.json` and task bodies too). `221`: on the host, every `merge` exit (merged, refused, verify failed) runs `deliverMergeOutcome`: a `[manager message]` line typed into a containerized worker's recorded pane (`worker-delivery.ts`) and `acknowledgeMergeRequestReports` on the task's merge-request reports. `238`: only an outcome `mergeOutcomeNotifiesWorker` passes is typed to the worker (merged, verify failed, or a refusal marked `workerFixes`); a refusal caused on the host or in the main checkout (the manager's own change, a staged file, a lock, an ignored folder) is not. After a merge the task worktree is kept while `activeWorkerOfTask` still names a worker; `finish-worker` removes it. `281`: `sync`, `worktree` and the worker-worktree setup call `reportBrokenRegistrations`, which prints every broken task worktree with its recovery commands and never fixes or stops anything. `310`: the worker-worktree setup reports the worktree NOT ready when any of its copies or settings writes refused a link (`linkRefused`). |
| `apps/maestro/src/core/worktree.ts` | `mainCheckoutRoot`, worktree branch/path naming, `WorktreePointer` (`074`); sibling `worktree-deps.ts` (`135`: lockfile package-manager detection and the missing-dependencies `STOP` notice that `worktree`/`freeform-check` print and `done` refuses on); the queue always resolves to the main checkout. In a worktree run (`104`) the orchestrator writes a missing channel file from the agent's returned payload, and worktree subagents are told their shell starts in the main checkout; see maestro-architecture `channels.md`. `281`: `brokenRegistrations` (sibling `<repo>-task-NNN` folders whose `.git` file names a missing `.git/worktrees/<name>`, so git cannot run there and uncommitted work is stranded), `recoveryCommands` (save the work as a patch from a temporary index, re-add the branch in a new folder, apply, swap folders, `git worktree repair`; `repair` alone cannot recreate a deleted admin directory; `301`: optional `recoverDir` for the patch and temporary index, default `/tmp/maestro-recover-<branch>`, printed commands unchanged) and `formatBrokenRegistration`; `fs`/`path` only, shipped through `maestro-session`. |
| `apps/maestro/src/core/worktree-adoption.ts` | `188`: `worktreeHolders` (sessions whose pointer names the worktree, or the task's claim holder) and `adoptionVerdict` (adopt only a registered worktree of the task's branch with no live holder). Pure; exported through the `maestro-session` bundle and used by `maestro-task-status.cjs`. |
| `apps/maestro/src/core/worktree-footprint.ts` | `265`: `provisionWorktreeInclude` / `formatWorktreeInclude` copy git-ignored `.worktreeinclude` paths into a new worktree (see [Worktree include](sub-concepts/task-claims.md#worktree-include-265)). `163`: `ignoredOnlyInWorktree` (ignored paths that exist only in the worktree; the list `merge` refuses on and `done` prints; `231`: dependency folders, `node_modules` at any depth, are skipped) and `provisionExcludedDirs` (copies git-excluded nested `.claude` directories into a new worktree). `244`: `isIgnoredFile` and `provisionIgnoredTask` (an ignored task file and the ignored `.claude` runtime, copied into a host worker's worktree). `310`: every write, removal or re-pointing inside a worktree goes through the no-follow helpers (`writeFileNoFollow`, `readFileNoFollow`, `copyFileNoFollow`, `mkdirNoFollow`, `removeNoFollow`, `copyTreeNoFollow`), which act through a folder descriptor confirmed via `/proc/self/fd` (narrowed, not closed, without it) and throw `WorktreeLinkRefusal` for a symlink at the path or any folder above it, or a hard-linked file; `linkOnTheWay` finds such a link and `plantedLinkAt`/`plantedLinksUnder` tell a link an earlier prepare placed from one a worker planted. The three provisioners return the links they refused in an optional `refused` list. Never replace one of these helpers with a plain `fs` call. The git runner is injected; `fs`/`path` only. See [Claims](sub-concepts/task-claims.md#worktree-footprint-163), [Ignored task file (`244`)](sub-concepts/task-claims.md#ignored-task-file-and-runtime-244) and `guard-design` (row 8). |
| `apps/maestro/src/core/landing-guards.ts` | `170`: `checkReportCommit` (the report guard behind `maestro-epic.cjs report`), `checkTargetCheckout` and `dirtyTrackedPaths` (the merge target guard, Maestro's state dirs excepted), `unwritablePaths` and `switchCommandFor` (switch-back). The git runner is injected; `fs`/`path` only. See [Finishing](sub-concepts/task-claims.md#finishing-a-worktree-task-076) and [Epics](sub-concepts/epics.md). `173`: repo paths (relative to the git top level, `diff.relative=false`) for git output and refusals, project paths converted only by `projectPrefixFor`; `overwrittenByMerge`/`formatOverwriteRefusal` (the named overwrite refusal) and `mergeTaskTrackers` (the tracker's three-way merge). `201`: `OverwrittenPath` gains `onBranch` and `inHead`; a path the branch lacks is never "identical", and a file new in this checkout is committed, never restored. `189`: `checkReportCommit` takes `defaultRef` (a container's base commit instead of its own view of the default branch). `191`: the commit range excludes everything reachable from the launch base, the local and `origin` default branch, and each `rebase (finish) ... onto <sha>` target in the task branch's reflog (`exclusionsFor`, `rebaseTargets`, `ownCommitsOf`), so a rebase onto a newer main leaves only the task's own commits. `200`: `mergedDefaultTips` also excludes the default-branch tip each `merge <default>` in the branch reflog brought in. `221`: `declaresDone` and `isMergeRequestReport` also classify inbox reports for `epics.ts` (the `watch` line's kind, merge-request acknowledgement). |
| `apps/maestro/src/core/landing-pr.ts` | `193`: `planPrLanding`, the `pr-plan` check (base from `origin/HEAD`, PR skill availability). See [Landing](sub-concepts/landing.md#pull-request-landing-193). |
| `apps/maestro/src/core/landing.ts` | `192`: `resolveLandingSettings` (the `landing` block), `isNeverCommitPath`/`isAutoCommitPath`, `waitForLocks`, `commitAutoPaths`/`undoAutoCommit`, `setAsidePaths`, `regenerateConflicts`/`undoRegeneration`, `snapshotCheckout`/`checkoutDifferences` (the `switch-back` overwrite check), `reachableFromDefault` (`mark-merged --merged-as`). See [Landing](sub-concepts/landing.md). |
| `apps/maestro/src/core/landing-record.ts` | `192`: the `landing` record type (`merged` / `pr-opened` / `refused`), `parseLandingRecord`, `formatLandingRecord`, `newestLanding`. Pure. |
| `apps/maestro/src/core/landing-user-files.ts` | `192`: `snapshotUserFiles`, `restoreUserFiles`, `saveUserFiles`, `changedUserFiles`, `addedUserFiles` (untracked and ignored files around a git step, with `COPY_LIMITS`). |
| `apps/maestro/src/core/landing-plan.ts` | `212`: `planMerge`, `formatMergePlan`: the read-only `merge-plan` report (READY/NEEDS, change classes, `BEHIND`/`merges`, one quoted command per `STEP`). See [Landing](sub-concepts/landing.md#merge-plan-and-one-approval-212). |
| `apps/maestro/src/core/verify-command.ts` | `170`: `resolveVerifyCommand` (`verify_command` in `maestro.json`, else a `verify` or `test` script, else none) and `formatVerifyResult` (the `VERIFY PASSED`/`FAILED`/`NOT CONFIGURED` line). Reads only; `merge` runs the command. |
| `plugins/maestro/scripts/maestro-post-mortem-context.js` | `PreToolUse`/`Skill` hook injecting the active task's `## Post-Mortem` section and `postmortems.log` tail before `/maestro-post-mortem` runs. |
| `apps/maestro/src/core/human-review-gate.ts` | `130`'s gate logic; `isReviewFile` and the `.review(-N).md` pattern. `<task>.review.md` and `<task>.review-N.md` sit in `.claude/maestro-tasks/` but are not tasks: `listTaskFiles` in `tasks.ts` (and its twin `maestro-tasks.cjs`) skips them, and also drops same-numbered side files with no `## Acceptance criteria` (`196`, `withoutSideFiles`). Any new lister must do the same. |
| `apps/maestro/src/core/gate-project.ts` | `190`: the one project-root walk (`projectRootCandidates`, `locateSessions` for gates; `maestroProjectDirs` for writers; `checkoutRootOf`, `enclosingProjectRoot`), shared with `session-name.ts` and `hook-arbitration.ts`. `fs`/`path` only. |
| `plugins/maestro/scripts/maestro-human-review-gate.js` | `PreToolUse`/`AskUserQuestion` hook denying the question until the round's review file exists. `190`: resolves the project from any folder in the checkout; accepts the review file from the session's checkout, the state's checkout or the main checkout; asks the user when it cannot tell whether a stop applies. |
| `plugins/maestro/scripts/maestro-write-tasks.cjs` | Writes a new batch from structured slice JSON, then calls the same `sync()`. Root = nearest ancestor with `.claude/maestro.json`, else git root, else start dir (`071`). `200`: refuses a stale container view before writing anything, and stamps each file it writes. |
| `plugins/maestro/skills/to-maestro-tasks/` | The authoring skill. |
| `apps/maestro/src/renderer/src/routes/maestro-tasks.tsx` | The app's view, two tabs (`236`): Tasks and Epics. Holds the page state (tab, Open/Closed and epic filters, selection), the Run with Claude (`claude.preview` + the confirmation dialog), Close and Delete handlers, and the `tasks:subscribe` call, whose pushes replace the loader's initial value and re-read the epic list. |
| `apps/maestro/src/renderer/src/components/maestro-tasks/` | The page's parts: `tasks-tab.tsx` (filters and list), `task-detail.tsx` (header, buttons, Copy prompt), `epics-tab.tsx` (epic list, its tasks, the copied start command: `/maestro:maestro-manager <slug>`, or with `manager_channels` on the `claude` launch line carrying the channel flag), `task-row.tsx` (shared by both tabs), `task-badges.tsx` (status and claim; the epic badge is `components/epic-badge.tsx`). |
| `apps/maestro/src/renderer/src/utils/epics.ts` | `236`: the `window.maestro.epics.list` wrapper and the pure filter and count functions. An epic's tasks and counts always come from the loaded tasks' `epic` field, never from the epic read. |
| `apps/maestro/src/core/epic-overview.ts` | `236`: `listEpicOverviews` (slug, EPIC.md goal, manager, unacknowledged count, and the channel start command from `managerStartCommand`) behind the read-only `epics:list` channel. App-only, kept out of `epics.ts` so the plugin libs do not change. |
| `apps/maestro/src/renderer/src/utils/maestro-tasks.ts` | Thin `window.maestro.tasks` wrappers: `getMaestroTasks`, `closeMaestroTask`, `deleteMaestroTask` (each close/delete returns the full recomputed list). |
| `apps/maestro/src/main/ipc.ts` | `tailTasks` wiring — `taskTails`/`taskSubscribers`, retargeted on project switch. |
| `apps/maestro/src/shared/ipc.ts` | The `tasks:subscribe`/`tasks:unsubscribe`/`tasks:init`/`tasks:update` channel contract. |
| `apps/maestro/src/preload/index.ts` | Exposes `window.maestro.tasks.subscribe`. |

## Task scopes (`235`)

A task in no epic can have a manager of its own. Its scope is written `task:<NNN>`; every `maestro-epic.cjs` command that takes a slug also takes it (an epic slug cannot contain a colon, so the two never collide). Its state lives in `<main>/.claude/managed-tasks/<NNN>/`, never under `.claude/epics/`, so epic listings and the app's epic views never show it. The tracker is not touched: the task's `epic` field stays empty.

- Scope lookup order: epic, then task scope, then none.
- A task scope has no `EPIC.md`, no start or end boundary and no cross-epic notes. `ready` lists only its own task, with a cap of 1.
- Linking a task to an epic is refused while a live manager holds its task scope.

## Stale container view (`221`)

A Docker worker can see an older `state.json` and `status.json` than the host's: the host replaces them
by rename, which a running container may never see, while a NEW file is always visible. So a
containerized worker writes only new files when its view is stale, and never rewrites `state.json`.
This narrows [Epics](sub-concepts/epics.md)' "Docker worker safety (`191`)" bullet "Stale shared
files": a stale `state.json` no longer refuses a worker's `report`, `review-request` or verdict check.

- **Loose reads.** `readEpicStateLoose` (no freshness check) backs read-only decisions that do not
  change while a worker runs: `epicOfTask` (plain `readTaskTracker`), `recordedWorker`,
  `approvalRouteForTask`, `reportCommandFor`, and the existence checks in `writeReport`/`writeReviewRequest`.
  `readEpicState` still refuses a stale view for everything that writes `state.json`.
  `clearManagerUnreachable` (`383`) reads loosely too: it writes only when an unreachable entry exists and the view is fresh;
  a stale view with an entry returns `kept-stale` and leaves it for the host, so `approval-request` never refuses on it.
- **Stale writes go to new files.** `viewIsStale` (container and `!isFreshShared`) routes `report` and
  `review-request` through `looseViewOf` under the epic lock: the inbox file is written, the log is not.
  The manager sees it as an orphan inbox entry (`orphanInboxEntries`, now also `mNNN` review pointers,
  read back from the pointer's `Review file`/`Round` header lines). The host's `updateState` path
  adopts those review pointers (`adoptOrphanReviews`).
- **Verdicts as files.** `recordReviewVerdict` on the host also writes `.verdicts/<id>-<task>.json`
  (`persistVerdict`, git-ignored folder). In a stale container it only **confirms** a verdict already
  in the log or a `.verdicts/` file, else throws telling the worker to wait for the manager's
  `[manager message]` line. `unacknowledgedReports` treats a `.verdicts/` file as deciding its request.
- **Merge outcome.** `acknowledgeMergeRequestReports` acks the task's merge-request reports after the
  host's `merge` acted on them (no write when none wait).
- **`watch` lines** now name the entry's kind (`manager review request, round N`, `note`,
  `merge request report`, `done report`, `report`), its task or sending epic, and say to run
  `reports <slug>` before replying. `watchEndLine`/`waitingInboxCount` give the line a watcher ends
  with: how many entries still wait, and to re-arm `watch` under Monitor unless the doorbell's test
  event reached the session (`247`: `watch` is only the fallback for a doorbell that does not deliver).

## User settings visibility (`309`)

`node <scripts>/maestro-task-status.cjs user-settings` is the one copy of the per-file rule for the user
Claude Code settings files. It is read-only and always exits 0. The sandbox-allow script and
`maestro-worker-runtime.cjs` call it; they must not keep their own copy.

**The one list of files** is `apps/maestro/src/core/user-settings-files.ts` (`userConfigDirs(env)` →
`{home, configDir, userDirs}`; `userSettingsFiles(env)`), re-exported by `plugin-entries/maestro-skill-availability.ts`
into the generated `lib/maestro-skill-availability.cjs`. Callers:

- `maestro-sandbox-allow.cjs`: `--user-settings` allowRead entries (`userSettingsFiles()`), `effectiveBool`
  (the `settings.json` entries), and `userSettingsVisibility` (spawns `user-settings`).
- `maestro-task-status.cjs`: the `user-settings` command, and `advanceHelperFor` (reads `userConfigDirs().configDir`).
- `maestro-worker-runtime.cjs`: `image`, `--print-tag` and `run` refuse while a file is hidden; `prune` keeps every image.

Both scripts load the lib lazily at call time. There is no fallback copy: a missing lib throws (only
`sandboxedNow` and the sandbox-allow fallback catch it).

`CLAUDE_CONFIG_DIR` grammar: a leading `~` or `~/` expands to HOME; `~user` and a `~` mid-path are literal.
The value is resolved, so a trailing slash or `.`/`..` segments are normalised.

Tests: `apps/maestro/test/core/user-settings-hidden-309.test.ts` and `sandbox-allow-user-settings-309.test.ts`;
the shared `CLAUDE_CONFIG_DIR` cases are in `apps/maestro/test/helpers/user-settings-cases.ts`.

Output contract (one JSON line on stdout; keys and the three `state` values are fixed, task 310 builds on them):

```json
{"sandboxed": true, "files": [{"file": "/home/u/.claude/settings.json", "state": "hidden"}], "hidden": ["/home/u/.claude/settings.json"]}
```

| Field | Meaning |
| --- | --- |
| `sandboxed` | The `isSandboxed` signal (`306`, from the generated skill-availability lib). |
| `files` | `settings.json` then `settings.local.json` under `~/.claude`, then the same pair under `CLAUDE_CONFIG_DIR` when set and different. |
| `files[].state` | `read` (parsed or readable), `absent`, or `hidden`. |
| `hidden` | The absolute paths whose state is `hidden`, in `files` order; always an array. |

Per-file rule: outside the sandbox a missing or unparseable file is `absent` and nothing is `hidden`. Inside
it, a missing file (ENOENT or ENOTDIR) is `absent` only when the MAIN checkout's `.claude/settings.local.json`
lists the file, or a folder holding it, in `sandbox.filesystem.allowRead`; otherwise it is `hidden`. Any other
read error is `hidden`. An unparseable file is `absent` either way. When the spawn of this command fails,
`maestro-sandbox-allow.cjs` reports `hidden: null` (unknown), and inside the sandbox every user file then counts as hidden.

## Protected copy and the pinned run (`289`)

- An excluded command runs the protected installed-plugin copy from `installed_plugins.json`, never a
  relative `.claude/scripts` path. A relative entry matched a planted file under a writable cwd (A7), and
  the main checkout's exclusion reached linked worktrees (B1). Both are closed by absolute pinned entries.
- The three gates read `maestro.json` only through `gateProjectConfig` (`gate-project.ts`), which returns `{ config }` or `{ refused }`:
  a confirmed Maestro worktree reads main's file at the same relative path, and anything unconfirmable, including a main file that is missing or not a v3 object, is refused (the gate denies). A worktree's own `maestro.json` cannot repoint `verify_command` (A10).
- A pinned run (`MAESTRO_PINNED_GIT`) allows only verified checkouts, allowlisted `GIT_*` env, the built-in
  `GIT_COMMANDS` set, and `-c` for `SAFE_CLI_CONFIG` keys. Refusals and the scratch folder for merge previews:
  `guard-design`.

## Relationships

- `maestro-architecture` — the orchestrator that consumes the queue, and the `success-path` the hook
  validates against.
- `plugin-libs-parity` (in `apps/maestro/.claude/skills`) — the generation rule this file is the
  documented exception to.
- `log-view` (in `apps/maestro/.claude/skills`) — the Session Log tail this queue's live-update
  pipeline mirrors: main-process poller, subscribe/unsubscribe IPC, single-owner-per-window tail,
  retargeted on project switch. The two are separate implementations by design, not a shared module
  — see [Live updates](sub-concepts/live-task-updates.md).

## Sub-concepts

- [Task files and the cascade](sub-concepts/task-files.md) — the format, `blockedBy`, `status.json`,
  and the batch write via `maestro-write-tasks.cjs`.
- [TaskCreate validation](sub-concepts/task-validation.md) — the hook, its warnings, its limits.
- [Claims](sub-concepts/task-claims.md) — `066`'s `claims/` overlay, liveness, reaping, the
  second parity pair, `074`'s worktree separation, not isolation (queue root stays the main checkout), and `098`'s
  freeform session presence, `freeform-check`, `103`'s `freeform-<id>` worktree, and `163`'s worktree
  footprint (ignored-only refusal, nested `.claude` copies).
- [Epics](sub-concepts/epics.md) — `084`: grouping tasks, the `epic` tracker field, the manager's
  report inbox with acknowledgement, and the design decisions; `085`: cross-epic notes between
  managers and the policy for what affects another epic; `125`: `ready`, the manager's spawn list; `158`: `boundary`, the start and end skill boundaries; `245`: a note that needs a reply and opening a closed manager; `238`, `266` and `281`: the epics.ts additions (the epics.ts row above; `252`: post-mortem items, see its Post-mortem items section; the sub-concept page is not yet updated for the `238`, `266` and `281` additions).
- [Landing](sub-concepts/landing.md) — `192`: the `landing` settings (auto-commit, never-commit, lock,
  regenerate), the `landing` record in the tracker, `mark-merged --merged-as`, and the `switch-back`
  refusal on a local file. `212`: the merge plan and the one-approval sequence, the landing-record commit, stray copies and the verify log. `288`: a Docker worker's merge (the merge turn, the test record, launch records and failure routing).
- [Delete and `postmortems.log`](sub-concepts/delete-and-postmortems.md) — `deleteTask`, the
  committed post-mortem history, and the context hook that feeds `/maestro-post-mortem`.
- [Live updates on the `/maestro-tasks` route](sub-concepts/live-task-updates.md) — `tailTasks` and
  the `tasks:subscribe` push channel.
