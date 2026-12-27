---
name: workers-and-landing
description: "Epic workers and landing: the worker container (image, mounts, secrets, compose services, prune), approvals, question gates, epic boundaries, and the merge, rebase and PR steps. Use when changing worker-*, landing*, merge-*, manager-* or epic-boundary.ts, or a worker, approval or merge is refused."
metadata:
  type: concept-skill
  version: "3.51"
  last-update: 418a7b3a591844e0ab242448a19e4c80daaa4cbe
---

# Workers and landing

How an epic's worker runs, how it gets its approvals, and how its finished branch lands. Everything here
is in `apps/maestro/src/core/`. What each command does is documented in the `task-queue` skill; this
skill covers the code: where things are, what must stay true, and what breaks quietly.

| For the behaviour of | Read |
| --- | --- |
| Spawning, resuming, pruning, approvals, boundaries | [Epics](../task-queue/sub-concepts/epics.md) |
| Merge, rebase, landing settings, the landing record, a Docker worker's merge | [Landing](../task-queue/sub-concepts/landing.md) |
| Report checks and finishing a worktree | [Claims](../task-queue/sub-concepts/task-claims.md) |
| The herdr pane relay | [Herdr relay](../maestro-architecture/sub-concepts/herdr-relay.md) |

| Before changing | Read |
| --- | --- |
| A mount, the image, the launch order, prune or the lock | [Container](sub-concepts/container.md) |
| An approval record, an escalation, an approval question's wording | [Approval records](sub-concepts/approval-records.md) |
| A merge check, a path list, a git call, the rebase | [Landing code](sub-concepts/landing-code.md) |
| Tests for any of these | [Test notes](agents/test.md) |

## Worker files

| File | What it holds |
| --- | --- |
| `docker-worker.ts` | `407`: the one reader of the Docker worker marker. `WORKER_RUNTIME_ENV` (`MAESTRO_WORKER_RUNTIME`) and `isContainerWorker` (trimmed, lower-cased, equal to `docker`; every check calls it). `shExitUnlessContainerWorker` is the POSIX sh copy the ref-guard hook runs without node. Self-contained copies of the reading are allowed only where a script must run alone: `maestro-secret-guard.js`, `maestro-check-runtime.cjs`, `maestro-step1-gates.cjs`, `scripts/with-verify-slot.mjs` and the ref-guard sh hook. `shell-names-407.test.ts` enforces that list. Imports nothing. |
| `worker-runtime.ts` | Plans the container: `resolveWorkerRuntime`, `detectToolchain`, `gatherImageSpec`, `dockerfileFor`, `imageTag`, `workerMounts`, `workerRunArgs`. `285`: worker secrets, `checkWorkerSecrets` (the launcher's one reader of `worker_env_file` and `worker_credentials`, at every launch and resume), `parseWorkerSecrets` (shape only, also the app's save check), `checkEnvFileText`, `reservedEnvReason`/`launcherEnvNames`, `protectedPathReason`, `CONTAINER_CREDENTIALS_DIR`. `286`: `worker_image`, `parseWorkerImage` (apt, rust, node and the `dockerfile` fragment path), `checkDockerfileFragment` (the one fragment checker), `readDockerfileFragment` (reads it from the main checkout; `gatherImageSpec` calls it), and the app's read and save, `workerImageView`/`workerImageSave` (the save keeps `node` and `dockerfile` as the file holds them). `287`: `workerRunArgs`' `services` input (network, label, `MAESTRO_WORKER_SERVICES`). The pure compose-services code moved to `worker-services-config.ts` (`368`). `313`: `workerRuntimeView`, the `/maestro` page's resolved worker-runtime slice (never throws; `null` config reads the defaults). `393`: `declaredMarketplaceSources` and `MarketplacePin.declaredSource` make the image's `known_marketplaces.json` carry the project's declared marketplace source (see [Container](sub-concepts/container.md)). |
| `worker-services-config.ts` | `368`: the pure half of `worker_services`: `parseWorkerServices` (shape), `checkWorkerServices` (against `docker compose config --format json`: unknown name, `container_name` on any started service, `network_mode` on a listed one), `servicesOverrideYaml` (drops published ports, un-fixes named networks and volumes with `!reset`, adds the maestro-owned network), `servicesProjectName`/`servicesProjectPrefix`, `composeFilesIn` (always the main checkout), the `compose*Args` builders and `composeVersionProblem` (2.24+). No process is spawned. |
| `worker-image-record.ts` | `368`: the image record (`.image-record.json`): `readImageRecord`, `writeImageRecord`, `checkImageRecord`, `pruneImageRecord`, `unknownImageCheck`. Reads and writes the record file only; spawns nothing. |
| `worker-prune-plan.ts` | `368`: the pure prune planning: `planPrune`, `formatPrune`, `formatBytes` and the prune input and plan types. `worker-prune.ts` runs docker and calls it. |
| `worker-status-line.ts` | `283`: `hostStatusLine`, the host user's `statusLine` for a Docker worker's launch-time settings (read at every launch; returns the object or none, plus one notice line). The launcher passes it to `workerRunArgs` (`statusLine`), which `containerSettingsOverride` puts in `--settings`. Rules: `maestro-architecture`. |
| `runtime-instructions.ts` | `374`: the orchestrator's runtime-specific rules (`renderRuntime`, `runtimeCommand`, `RUNTIME_PARTS`), printed by `maestro-task-status.cjs runtime <worker\|merge>` from `MAESTRO_WORKER_RUNTIME`. Text only; the CLI glue is `plugin-entries/maestro-stop-instructions.ts`. |
| `worker-prune.ts` | `runPrune`, the docker side of `prune`, and `parsePruneReport` for the app. The pure planning is `worker-prune-plan.ts` (`368`). |
| `worker-image-inputs.ts` | `339`: `committedImageInputs`: the image keys of `maestro.json` and the Dockerfile fragment from the default branch's commit, refused when the working tree differs. Only the pinned `image` and `prune` use it. |
| `worker-lock.ts` | `acquireWorkerLock`: one lock per project for an image build and a real prune. |
| `worker-readiness.ts` | `computeWorkerReadiness`: is the daemon reachable, does the token file exist. |
| `worker-launcher.ts` | The app's spawns: `probeDockerDaemon`, `rebuildWorkerImage`, `pruneWorkerImages`. |
| `worker-herdr-relay.ts` | `startHerdrRelay` (host) and `herdrStateScript` (container), which share one state file. |
| `worker-delivery.ts` | `deliverToWorker`: types a `[manager message]` line into a Docker worker's pane. `326`: `sendToWorker`, the manager-only `send --task --file` free-form message, shares the same delivery and pane checks (`338`: both refuse a finished worker, the caller's own pane and a pane recorded for another unfinished worker; `342`: one function, `checkWorkerPane`, makes those checks for both). `280`: `closeWorkerPane` and `closeReport` (the `close-worker` gate: closes a merged Docker worker's recorded `w<id>:p<id>` pane (letters and digits, `wR:p3M`) through `herdrPaneCloser`, `herdr pane close`). `330`: `exemptFinishCheck`, the gate of the pinned sandbox-exempt `finish-worker`. `338`: `approve` types `approvalDecisionMessage` and `review-verdict` its verdict line through `deliverToWorker`; the decision line never counts as an approval. |
| `worker-services.ts` | `287`: a Docker worker's compose services (`worker_services`). `startWorkerServices` (compose version, config, name check, override, `up --wait`; a failure stops what started), `stopWorkerServices` (a normal exit), `removeWorkerServices` (`finish-worker`), `pruneWorkerServices` (`prune`), `runStepsHoldingServices` (a launcher step that throws after the start stops them). The docker runner is injected. The pure half is `worker-services-config.ts` (`368`). |
| `docker-reason.ts` | `331`: `dockerFailureReason`, the one rule for which line of a failed docker call a message shows: drop the `See 'docker … --help'.` hint, take the last line naming `error`, else the last line, else `exit <status>`. `worker-prune.ts` and `worker-services.ts` share it. |
| `worker-coverage.ts` | `398`: `workerCoverage`, the one answer to whether a container worker is covered: `host`, `unknown` (task not established), `refused` (config refused) or `known` (`{task, covered}`). `workerTaskFromBranch` reads `MAESTRO_WORKER_BRANCH`. Used by the Step 1 line and the pre-claim hook. |
| `worker-question-gate.ts` | `checkWorkerQuestion`, and `step1ManagerQuestionNote` (`398`, the covered worker's Step 1 clause): which questions a worker may ask the user. `338`: `workerQuestionRefusal` (the refusal text a filing failure keeps), `filedQuestionsReason` (the deny after a filing), `askedQuestions`, `questionFileText`. |
| `worker-hook-proof.ts` | `406`: the proof that a container's hooks ran. `writeStartMark` (session-start hook, writes `start-mark.json`), `startStepRefusal` (the start step) and `commitStopRefusal` (`approval-check` and `approval-request`: a tool call logged in the last 120 seconds). `fs` and `/proc` only, starts no process; fails closed. Limits: [Container](sub-concepts/container.md), "Proof that the hooks run". |
| `worker-question-filing.ts` | `338`: `fileWorkerQuestions`. `342`: `questionGateDenial`, called by `maestro-worker-question-gate.js` on a refused `AskUserQuestion` from a covered worker, files each question with `writeQuestionText` (`epics.ts`) straight into the inbox under `workerQuestionKey` (task plus folded question text, hashed), with no file in the worktree, and words the whole deny; it never throws. Nothing filed keeps the refusal text; some filed names the unfiled questions. |

## Manager and epic files

| File | What it holds |
| --- | --- |
| `manager-approval.ts` | Approval records: `approveStop`, `escalateStop`, `recordUserAnswer`, `checkApproval`, `classifyEscalation`, `approvalRoute`, `parseEscalationAnswers` (also the manager page's marker reader). `410`: `handOverCommitApproval` (the merge turn's commit record for a Docker worker's tip), `plainMergeTurnHandOver`, `handOverManagerLine`, `handOverWorkerLead`. |
| `manager-channels.ts` | The `manager_channels` launch flag: `installedMaestroMarketplace`, `managerStartCommand`. |
| `manager-herdr-resume.ts` | `394`: herdr's stored resume command for a recorded manager, flag included (`planManagerHerdrResume`, `runHerdrResumeCalls`). Behaviour: [Herdr relay](../maestro-architecture/sub-concepts/herdr-relay.md). |
| `manager-question-gate.ts` | `checkManagerQuestion`: refuses a menu question when `manager_plain_questions` is on. |
| `manager-review-label.ts` | `MANAGER_DIRECTION_CHANGE_LABEL`, read by both the seed and the workflow canvas. |
| `manager-page.ts` | `268`: the desktop app's manager page, not part of the worker or landing flow: `loadManagerPage` (`269`: its `menu` field, from `pageMenu`), `conversationEntries`, `replyRefusal`, `replyToManager`, `focusManager`, `resolveManagerKey` (exported, `270`; the one key-to-project resolver, the epic must exist). `269`: `answerManagerMenu` (presses a button's keys), `managerReviewFile`, `openManagerReview` (with an injected `ReviewOpener`). Herdr is injected as `HerdrPort`. It types the user's reply into the manager's pane only while it waits; that text is never an approval. Behaviour: `managers-rail` (in `apps/maestro/.claude/skills`). |
| `manager-menu.ts` | `269`: the pure half of the page's menu buttons: `menuOptions` (the numbered run on screen), `pendingToolUses`/`pendingToolUse` (transcript), `recogniseMenu` (`approval` or `permission`, else null), `keysFor`, `pageMenu`, `sameScreen`, and the review-file readers `latestReviewFile`, `isSafeReviewFile`, `copyReviewFile` (`REVIEW_COPY_MAX_BYTES`, 4 MB). |
| `manager-completions.ts` | `270`: the reply box's completion lists for the manager's own project: `loadManagerCompletions` (key resolved by `resolveManagerKey`), `readCompletions` (skills, then project and user `.claude/commands`, agents, `listTrackedFiles` capped at `COMPLETION_FILES_MAX`), `readCommandsFromDir`. Read-only, never throws. |
| `epic-boundary.ts` | `runEpicBoundary`: decides, claims and scopes an epic's start or end step. |

## Landing files

| File | What it holds |
| --- | --- |
| `landing-guards.ts` | `checkReportCommit`, `checkTargetCheckout`, `unwritablePaths`, `mergeTaskTrackers`, the path helpers. `365`: `isToleratedWorktreeStatusLine` (the one definition of the uncommitted task-worktree lines `merge` and `docker-merge` tolerate) and `checkTaskWorktreeCommitted` (refuses a `Merge request:` report and `approval-request --stop merge` over any other uncommitted line). |
| `landing-plan.ts` | `planMerge`, `formatMergePlan`: the read-only `merge-plan` report. |
| `landing.ts` | `resolveLandingSettings`, `waitForLocks`, `commitAutoPaths`, `setAsidePaths`, `regenerateConflicts`, `reachableFromDefault`. |
| `landing-user-files.ts` | `snapshotUserFiles`, `restoreUserFiles`: untracked and ignored files around a git step. |
| `worktree-teardown.ts` | `284`: `tearDownWorktree`, `trustedTeardownCommand`, `runProjectCommand`: the project's `worktree_teardown`, run before a task worktree is removed. |
| `teardown-run-files.ts` | `284`: `teardownRunFiles`: the changed files of a Docker branch the teardown could run on the host. |
| `landing-record.ts` | `LandingRecord`, `parseLandingRecord`: what became of a task's branch. |
| `landing-pr.ts` | `planPrLanding`: the base branch and PR skill, checked before anything is pushed. |
| `merge-trust.ts` | `planTrust`, `planHostVerify`, `resolveMergeRuntime`, `classifyHostRun`, `decideFailure`. |
| `merge-turn-gate.ts` | `judgeHandedMerge`: the one merge the landing gate judges as a commit stop, for a Docker worker or (`315`) a host worker, whose HEAD may be detached at its branch's tip. `mergeTurnSteps` prints the order (`410`: a Docker worker checks its commit approval first and requests it only when the check fails). |
| `merge-turn-files.ts` | `385`: the merge turn and test record as new files beside an epic's or task scope's `state.json`, for a running container whose view of it is stale. `.merge-turns/<seq>-<task>-<base>` and the tombstone `<seq>-<task>-released` (empty files, the name is the data): `writeTurnFile`, `writeTurnTombstone`, `newestTurnFromFiles`. `.tested/<task>.json`: `writeTestedFile`, `readTestedFile`. `ensureTurnRecordDirs`/`ensureScopeTurnDirs` make both folders (`.gitignore` of `*`). `fs`/`path` only; never imports `epics.ts`. |
| `verify-command.ts` | `resolveVerifyCommand`: the check a merge runs, from `maestro.json` or a detected `verify` or `test` script. It only picks the command. |
| `rebase-guard.ts` | `checkRebaseWritable`, `snapshotForRebase`, `restoreAfterFailedRebase`. |

## Rules that hold across these files

- **A host worker is not isolated.** Its session can write the main checkout's branches, almost all of its `.git` and every folder granted in main's local settings. Its `settings.local.json` commit grant is not a boundary. Use a Docker worker when isolation matters. Probe record: `guard-design`.
- **What a worker can write proves nothing in its favour.** A container can edit the epic's state, the
  tracker and its test record. Whether a task ran in Docker comes from the launch record the host
  launcher writes under the user's home.
- **A fact that can't be read never passes a gate.** It is `null` or `unreadable`, and that refuses. It
  never means "no record", and a failed docker query never means "no images".
- **Docker-only manager and landing text is read per worker (`374`).** Its home is the plugin's `references/` files, read by each worker's recorded runtime (`show` and `reports` print `worker runtime: docker|host|not recorded`), never the live `worker_runtime`: the manager's `containerized-worker.md`, and `land-the-task`'s `containerized-worker.md` and `host-merge-turn.md`. A move keeps every rule; a reference a runtime reads alone must stand on its own.
- **A Docker worker runs `worktree` and `freeform-check` itself (`324`).** `excluded` prints the plain `node .claude/scripts/maestro-task-status.cjs --project <main> <id>` line with no `! `, since the container's sandbox is off. Other ids stay `!` lines. Rules: `maestro-architecture`.
- **A host merge is a `!` line, not an excluded command (`289`).** Only the Docker-worker merge is a sandbox
  exclusion. A pinned `!` merge, verify, regenerate or teardown refuses git words with `$` or globs, `-c`,
  `GIT_*`, and non-built-in git subcommands (help, bundle, archive included). See `guard-design`'s pinned-run
  refusal contract. On Linux with no runtime folder the merge preview shows the blocker.
- **A merge request needs a clean task worktree (`365`).** `Merge request:` reports and `approval-request --stop merge` are refused while the task worktree holds any uncommitted line other than the two `isToleratedWorktreeStatusLine` accepts, the task's own `.claude/maestro-tasks/` files included. Both callers are in `plugins/maestro/scripts/maestro-epic.cjs` (the `report` and `approval-request` handlers, not `epics.ts`); `maestro-task-status.cjs` `mergePreconditions` and `merge-plan` read the same function. The commit stop is not checked.
- **A Docker worker's merge is the `docker-merge` exclusion (`330`).** `merge-plan` prints it as its own step (`PlanInput.dockerMerge`): separate when the exclusion is in effect, else part of the user's `!` line. A sandboxed `merge` of a Docker task refuses and names it. `388`: when in effect, with changes to set aside, the step is `docker-merge <task> --set-aside <path>...` and the plan prints no `set-aside` or `restore-stash` step: the exempt run reads the plan again and refuses unless the paths match, stashes them as `maestro-merge-<branch>` (hooks and fsmonitor off), merges, and pops that stash by its commit on exit, whatever the merge did. A pop conflict keeps the stash, names each kept entry with its restore command `git -C <top> stash apply <sha>` (`q060`), and exits 1; a stash missing at restore exits 1 and names its commit; an earlier stash of that name refuses the run, naming its entries the same way. Stash lookups match the exact `maestro-merge-<branch>` name, never a substring or `refs/stash`. No sandboxed git step runs in between, since a sandboxed `git stash push` can leave the `.git/config.lock` placeholder (`381`).
- **The pinned `finish-worker` is git only (`330`).** `excluded finish-worker` prints `node <plugin>/scripts/maestro-epic.cjs --project <main> finish-worker`, a sandbox exclusion run from the main checkout only. It removes a merged Docker worker's task worktree (`git worktree remove`, no `--force`) and deletes its `task-NNN` branch with `-d`, nothing else: no worktree teardown, no compose call, no project command and no epic record change, since those read files a sandboxed session can write. It refuses for no recorded Docker worker, a host launch record that says host or cannot be read, a task not recorded as merged, a branch not merged into the main checkout's HEAD, or a worktree that is not the task's own. Listed in `protected-plugin.ts` (`EXCLUDED_IDS`, `ENTRY_SHAPE`); its floor is plugin 0.16.106 (`PINNED_COMMANDS_MIN_VERSION`). `331`: it prunes a stale worktree entry at exactly the task's expected path, then runs `git branch -d`; `git worktree prune` clears every stale entry in the repository, not only that one. `339`: a real folder at that path holding only OS junk files (`OS_JUNK_FILES`, exact names, regular files) counts as gone: the files are unlinked one by one and the folder removed with `rmdir` before the prune; anything else refuses. A sandboxed `finish-worker` first probes git's worktree entry (its admin folder and `.git/worktrees`, by creating one file) and, when either cannot be written, never starts `git worktree remove` (which deletes the files before it fails on the entry) and names the exempt form.
- **The pinned image build refuses a working tree that differs (`339`).** The manager runs `maestro-worker-runtime.cjs --project <main> image` and `prune` as sandbox exclusions. A sandboxed session can write `maestro.json` and the Dockerfile fragment, and the image build runs the fragment's `RUN` lines with Docker outside the sandbox, so the pinned build reads those inputs from the default branch's commit and **refuses when the working tree's differ** (the other choice, building the committed text whatever the working tree holds, was rejected: the launch computes its tag from the working tree, so a build from committed text would make a tag the launch never finds, and the manager would loop on "image missing"). The user's own `!` image keeps reading the working tree. The exempt runs also refuse a `docker`, `git`, `node` or `claude` found through `PATH` in a session-writable folder, and build a local-directory marketplace from the installed plugin copies, never its source folder. Details: [Container](sub-concepts/container.md), "The pinned image build and prune".
- **A Docker worker's merge runs only git on the host**, never a project command, except the default branch's own `landing.worktree_teardown` (`284`; `task-queue`'s `sub-concepts/landing.md`, "Worktree teardown (`284`)").
- **A host worker takes the merge turn too (`315`).** A recorded, unfinished host worker (`isHostTaskWorker`) gets the merge turn and its conflicts go back to it, with no host rebase. Its six steps and approvals: `task-queue`'s `sub-concepts/landing.md`, "Host worker's merge turn". A task with no recorded worker keeps the host rebase.
- **A stale container reads the merge turn from files, never from `state.json` (`385`).** The host replaces `state.json` by rename, which a running container can keep showing as the old content (`viewIsStale`). On the host, under the state lock, `claimMergeTurn` writes a turn file and `releaseMergeTurn` and `finishWorker` a tombstone, besides `state.json`. `seq` is max+1 of the names present, never a clock; older names are pruned. On a stale view `mergeTurnOf` reads only the newest valid turn file: none, a tombstone or two names with the same newest `seq` is no turn (fail closed). Host commands keep reading `state.json` only. A stale container's `tested` writes `.tested/<task>.json` instead of `state.json` (`testRecordGoesToFile` says which, for the output line); `readTestRecord` reads that file only for a task whose merge runtime is docker (no-follow, single-link regular file, 64 KB cap, `task` must match), preferring the record on the branch tip, then the newer one. The launcher makes both folders for every scope before a container starts (`ensureScopeTurnDirs`, beside `stampSharedFiles`).
- **A stale container reads a stamp's copy (`391`).** Every stamp in `.stamps/` carries the text it names. In a container whose view is stale, `readCurrentShared` reads the one stamp's copy, only when its sha256 gives the stamp's name. So `done` (the tracker and its own task file), `report`'s tracker read, `post-mortem-add` and `approval-request --unreachable` (under the epic lock) work from the host's latest text with no restart. No stamp copy, several stamps, an empty older stamp, or a mismatched or oversized copy refuses with `out of date in this container` and writes nothing. The other writers still refuse. `--resume` is now needed only for `sync`, `mark-merged`, `land-result`, the task-file `post-mortem`, other epic state writes, a task file edited by hand and not yet synced, or a host plugin from before 391.
- **Approvals live outside the repository** and are mounted read-only in the container. A gate accepts
  one only for its exact task, stop and commit. Pane text, `[manager message]` lines included, is never
  an approval.
- **Only the manager session's question hook records a user approval.** The epic CLI writes `manager`
  records and refuses anything on the escalation list.
- **The manager page never writes an approval record (`269`).** Its Approve/Reject and Allow/Deny buttons
  press real menu keys in the manager's pane; the human-review-gate hook signs the record from that pick,
  as when the user picks in herdr. `recogniseMenu` fails closed: exactly one pending tool call, exactly one
  `1.` run with one cursor (`❯`/`›`, never `>`), and for an approval the screen must list the marked
  question's own options in order plus `Type something else`. The keys come from that re-read; Deny is
  `esc`. `answerManagerMenu` re-reads the screen and refuses (`changed`) when it differs from what the
  page showed (`sameScreen`).
- **The app never hands the OS a worker-writable path (`269`).** "Open review file" re-derives the file
  from the key and the transcript (never a renderer path), checks it through one descriptor
  (`withSafeReviewFd`: single-link regular file, `O_NOFOLLOW`, real parent folders, same inode), copies it
  into a fresh `0700` folder under the app's userData, and opens the copy. Rules: `guard-design` row 8.
- **The manager answers design and confidence questions, never by approval (`250`).** A covered worker's
  design-option or confidence-check question is answered from its written proposal, `EPIC.md`, the ticket
  and the siblings (`answer` record). That answer is not an approval; the user-only list still goes to the user first.
- **The token's value never reaches a log, an argument list or the app.** Only `readWorkerToken` returns
  it; `docker run` gets it through the environment. `worker-readiness.ts` only checks that the file exists.
- **A worker secret's value never reaches an argument list, a message or the app (`285`).** The env file
  goes to `docker run` as `--env-file <path>`; the credentials folder is mounted read-only, as a whole
  folder (so a file the host replaces by rename stays visible), at `/run/maestro-credentials`, and each
  `worker_credentials.env` name is set to a path inside it. Both paths must be outside the repository and
  every task worktree (`<repo>-task-<n>` siblings too, registered or not). A refusal names the setting and
  a line number, never a value. Reserved names (ANTHROPIC_*, CLAUDE_*, HOME, PATH, NODE_PATH, every name the
  launcher sets and its prefix family) are read off the real `docker run` builders by `launcherEnvNames`, so a
  variable added to a builder is reserved with no list to keep. The credentials folder's deny rules
  (`CREDENTIALS_DIR_PATTERNS`) are baked into every image whether a project sets it or not, so the setting
  never changes the image tag; `maestro-secret-guard.js` spells the same path by hand.
- **The only Dockerfile text a project adds is its committed fragment (`286`).** `worker_image.dockerfile`
  names a repo-relative file of RUN, ENV, ARG and `COPY --from=<image>` lines. `checkDockerfileFragment` is
  the one checker, run at gather time and again in `dockerfileFor`, and what it checks is exactly what is
  emitted. The fragment goes after maestro's root toolchain layers and before the user creation, so
  everything that protects the session still follows it. Every other `worker_image` key stays a plain value.
  Rules: [Container](sub-concepts/container.md) and `maestro-architecture`'s `sub-concepts/hooks.md`.
- **Most of these modules start no process.** Git, docker and pane runners are injected. The spawns are
  in `worker-launcher.ts` (docker and the launcher script), `worker-delivery.ts` (the default pane
  runner and `herdrPaneCloser`, `280`) and `epic-boundary.ts` (read-only git); `test/isolation.test.ts` holds the allow-list. The
  container's own spawns belong to `plugins/maestro/scripts/maestro-worker-runtime.cjs`.
- **The app never builds or prunes an image itself.** It runs the same launcher command a user would, so
  the lock, the tag and the prune rules exist once.
- **Shared state is listed in round one (`388`).** A change that creates, reads or removes state shared between worktrees (a stash, a ref, a lock, a shared file) lists each way it can already exist, be missing or belong to another task, and what the code does in each; `388`'s stash took seven review rounds, one case each.

## Task scopes (`235`)

- A task scope's state is in `<main>/.claude/managed-tasks/<NNN>/`, and its worker is named `task-<NNN>`.
- `ready` lists only that task, with a cap of 1.
- `.claude/managed-tasks` sits in every list `.claude/epics` sits in, and in no list wider: `SHARED_WRITABLE_DIRS` (`worker-runtime.ts`) and `MAIN_CHECKOUT_SHARED_DIRS` (`worktree-write-guard.ts`, seven folders: `maestro-tasks`, `epics`, `managed-tasks`, `channels`, `maestro_sessions`, `maestro-metrics`, `logs`).
- The approval folder for a task scope is named with a colon (`task:<NNN>`). Windows does not allow that in a folder name: a known limit, not checked there.

## Epic boundaries and manager start

- **A boundary run counts as claimed only when its scope file was written**, all inside one
  `updateState`. The git timeout (10 s) stays below the epic lock's stale age for that reason. `--force`
  re-runs only a boundary already claimed, and a run folder is never reused.
- **The epic's base is recorded at the first claim and never moves.** Without one, the end scope falls
  back to each task's landing commit, then to the touched surfaces.
- **Unacknowledged inbox files hold the end boundary back.**
- **The end boundary archives decided post-mortem items (`371`).** `boundary <slug> end` moves them to `post-mortem-archive.json`; the archive outcome prints as a second line (`moved N`, or `NOT done` with the error). It also runs on an `already ran` re-run. Details: `task-queue`'s `sub-concepts/epics.md`, "Post-mortem items (`252`)".
- **The channel flag takes a list, so it must come last** on the manager's command line. When two
  marketplaces qualify, the manager starts without the flag.

## Things that bite

- **An edit here reaches no worker until the plugin bundles are rebuilt.** This code only plans the
  container; a plugin script runs docker, from a bundled copy.
- **A project folder below the git top** breaks any check that mixes the two path bases. See
  [Landing code](sub-concepts/landing-code.md).
- **Docker-worker advice (`392`).** Under `MAESTRO_WORKER_RUNTIME=docker` no printed text names `maestro-sandbox-allow` or `/maestro-update`. A host step is a `! node <main>/.claude/scripts/…` line only when `trustedHostScript` finds the script on a read-only mount up to the main checkout; otherwise it is prose naming the main checkout. `--print worktree` and `freeform-check` print the plain line (`324`). `install` and `uninstall` refuse in a container. Host-only text a container cannot print stays: the `docker-merge` line (`sandboxedSession()`), `advanceHelperFor`'s `--user-settings` opt-in, `UNREADABLE_LAUNCH_FIX`, the launcher's `--user-settings` advice.
- **Skill wording is an input.** `classifyApprovalPrompt` recognises commit and merge prompts by their
  text, so rewording a landing skill can stop the gate seeing them. The same holds for the manager page
  (`269`): an approval question's option labels must start `Approve` and `Reject` (exactly one each), or
  the page shows no buttons.
- **The menu keys are a recorded precondition (`269`).** A single digit picks a numbered option with no
  Enter, and `esc` denies a permission prompt (Claude Code v2.1.352, herdr 0.9.5). A Claude Code release
  that changes either breaks the buttons silently; re-check them there.
- **`worker-delivery.ts` skips host workers**, and a refused merge reaches the worker only when
  `mergeOutcomeNotifiesWorker` says so. A failed delivery prints the line to type.
- **`close-worker` must run before `finish-worker`.** `finish-worker` drops the recorded pane id, so a
  close after it finds no pane and refuses. Only the close gate requires `w<id>:p<id>` (letters and digits, `wR:p3M`); `isValidPaneId` is unchanged.
- **`close-worker` in a sandboxed manager needs the launch-record read entry (`327`).** The launch record lives in `~/.config/maestro/launches`, which the sandbox hides unless the project's `settings.local.json` lists it in `sandbox.filesystem.allowRead`. Install and update add that entry (read only, never `allowWrite`); a project not updated since refuses with `NOT closed`, and `UNREADABLE_LAUNCH_FIX` (`merge-trust.ts`) names `/maestro-update` as the fix. A missing record with an epic that records the worker as Docker still closes (task 280, q054); only a host or an unreadable record refuses.
- **A covered worker's refused question is filed by the gate, not the worker (`338`).** The gate files each question of a call (`fileWorkerQuestions`) and names the ids in the deny. A `gateProjectConfig` refusal still denies first, with no filing. Only a filing failure keeps the old refusal text, which names the manual `question` command. `342`: a question is keyed by its task and text, so a re-ask while it waits, or a retry after a call filed part-way, returns the waiting id (no duplicate). An answered question asked again is filed anew.
- **`resolveCodeModeModel` holds full model ids.** A new model needs an edit there.
- **The fragment checker mirrors buildkit's parser (`286`).** `buildkitLines` and `BUILDKIT_CONTINUATION`
  copy buildkit's line-continuation and comment rules, and a final re-read refuses anything Docker would join
  into maestro's next line. A change to how lines are joined, trimmed or split must keep that agreement; the
  heredoc rule over-refuses on purpose. With no fragment set, the Dockerfile and the image tag are unchanged
  (`imageTagInputs` adds `dockerfile` only when set).
- **A worker's services run the main checkout's compose file (`287`).** A branch that edits its service
  setup is tested against main's version until it lands; `servicesOriginNote` prints that at every start.
  The services project name must stay the same at start, stop, resume, finish and prune, or `prune` loses
  track of a running worker's services.
- **Ignored-mode Docker launch (`222`, changed by `292`).** The launcher's prepare step (`worker-worktree` with
  `MAESTRO_WORKER_RUNTIME=docker`) copies the ignored task file and `.claude` runtime into the worktree; the
  worker's claude now starts in that worktree, so its `.claude` is the project's. The worktree's `.claude` copy
  is untracked, so the launcher mounts the container `settings.json` copy read-only over it (a tracked file is
  never mounted over; a link on the overlay path, a git failure or a tracked `settings.local.json` refuses the launch). Checked by a test only, not by a real container run. Prepare details: `task-queue`'s
  `sub-concepts/task-claims.md`; layout, managed settings and `launch_dir`: [Container](sub-concepts/container.md).
- **The merge ignored-paths check skips OS junk (`331`).** `.DS_Store`, `Thumbs.db` and `desktop.ini` (exact case, files only) are never listed as would-be-lost; a folder of that name still is. See `task-queue`'s `sub-concepts/task-claims.md`.
- **Host prepare runs unsandboxed (`310`).** `worker-worktree` is a sandbox exclusion, so its writes into an existing worktree are fd-pinned and refuse links (`guard-design`, row 8 and its section). `git worktree add` still runs the main checkout's hooks, which is out of scope.
- **A NOT ready prepare stops the launch (`329`).** `runPrepare` (plugin `maestro-worker-runtime.cjs`) echoes the prepare output and, when it holds a `Maestro tasks: worker worktree for <task> is NOT ready: <why>` line, stops before install and container. `prepareNotReadyReason` reads that line; `prepareRefusalMessage` is the refusal text. A prepare that fails without that line still starts the worker.
- **Worker secrets are checked only by the launcher (`285`).** The `/maestro` page's save runs
  `parseWorkerSecrets` (shape, reserved names, a path inside the repository) but never opens either file;
  whether the paths exist and what the env file holds is `checkWorkerSecrets`' job at each launch and resume.
  The same name in both settings is refused there. Every subagent in the container can read the variables,
  and they may appear in kept transcripts.
- **Hidden user settings (`309`).** Inside the Bash sandbox, `~/.claude/settings.json` can be hidden (ENOENT with no `--user-settings` opt-in covering it). Then:
  - **Prepare** (`worker-worktree`) writes no advance-branch entry and prints `advance-branch NOT granted` with both remedies: apply the opt-in (`maestro-sandbox-allow.cjs --apply --user-settings`), or run prepare on the host with `!`. Outside the sandbox the output is unchanged.
  - **`image`, `run` and `--print-tag`** refuse with the exact `! node …` host command, because the image tag is computed from that file's enabled plugins.
  - **`prune`** treats the current tag as unknown and keeps every image (it prints `the current image tag is unknown; no image is removed`).
  - Rule and per-file states: `task-queue`'s "User settings visibility (`309`)" section; the write-grant decision: `guard-design` row 7.

## Related skills

- `task-queue`: the commands that call this code, and the epic, claim and tracker state it reads.
- `guard-design`: read it before changing a gate. It owns the merge-turn rule and the approval guard.
- `maestro-architecture`: the hooks that run the question gates and the approval guard.
- `maestro-config-model` (in `apps/maestro/.claude/skills`): the `maestro.json` keys read here.
- `managers-rail` (same place): the app's managers rail and manager page, which `manager-page.ts`, `manager-menu.ts` and `manager-completions.ts` serve.
- `plugin-libs-parity` (same place): which bundle carries which file. Follow it after an edit.
