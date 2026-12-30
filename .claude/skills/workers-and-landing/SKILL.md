---
name: workers-and-landing
description: "Epic workers and landing: the worker container (image, mounts, secrets, compose services, prune), approvals, question gates, epic boundaries, and the merge, rebase and PR steps. Use when changing worker-*, landing*, merge-*, manager-* or epic-boundary.ts, or a worker, approval or merge is refused."
metadata:
  type: concept-skill
  version: "3.62"
  last-update: 8ecb5deddc2512e0315bd374ba0163aa24e48d21
  cleaned-size: 15185
  cleaned-sub-size: 43985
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
| A mount, the launch order, prepare, worker hooks, secrets, compose services | [Container](sub-concepts/container.md) |
| The image tag, the Dockerfile fragment, the image build, prune or the lock | [Image build](sub-concepts/image-build.md) |
| An approval record, an escalation, an approval question's wording | [Approval records](sub-concepts/approval-records.md) |
| A merge check, a path list, a git call, the rebase | [Landing code](sub-concepts/landing-code.md) |
| `docker-merge`, `close-worker`, `finish-worker`, a `!` line for them | [Host commands](sub-concepts/host-commands.md) |
| State a running container reads: the merge turn, test record, stamps | [Stale container](sub-concepts/stale-container.md) |
| `manager-page.ts`, `manager-absorbed.ts`, `manager-menu.ts`, `manager-question-memory.ts`, `manager-completions.ts`, `worker-conversation.ts` (the app's manager page and its worker tabs) | "Manager page" below, then [Manager page](sub-concepts/manager-page.md) |
| Tests for any of these | [Test notes](agents/test.md) |

## Worker files

| File | What it holds |
| --- | --- |
| `docker-worker.ts` | `isContainerWorker`, the one reader of the Docker worker marker (`MAESTRO_WORKER_RUNTIME`), and its sh copy for the ref-guard hook. Only scripts that must run alone may copy the reading; `shell-names-407.test.ts` holds that list. Imports nothing. |
| `worker-runtime.ts` | Plans the container: runtime and toolchain, image spec, Dockerfile, tag, mounts, run args, worker secrets, `worker_image` (also the app's read and save), and `workerRuntimeView` for the `/maestro` page (never throws). |
| `worker-services.ts`, `worker-services-config.ts` | Compose services: the docker side (injected runner), and the pure config, checks and override. |
| `worker-image-record.ts` | The image record `.image-record.json`. Spawns nothing. |
| `worker-image-inputs.ts` | `committedImageInputs`, used only by the pinned `image` and `prune`. |
| `worker-prune.ts`, `worker-prune-plan.ts` | The docker side of `prune`, and its pure planning. |
| `worker-lock.ts` | One lock per project for an image build and a real prune. |
| `worker-status-line.ts` | `hostStatusLine`: the host user's `statusLine`, read at every launch and put in `--settings`. Rules: `maestro-architecture`. |
| `runtime-instructions.ts` | The orchestrator's runtime-specific rules, printed by `maestro-task-status.cjs runtime <part>`, one of six parts: `worker`, `freeform`, `routing`, `post-mortem`, `report` and `merge` (`419`). Text only. |
| `worker-readiness.ts` | Is the daemon reachable, does the token file exist. |
| `worker-launcher.ts` | The app's spawns of docker and the launcher script. |
| `worker-herdr-relay.ts` | `startHerdrRelay` (host) and `herdrStateScript` (container), which share one state file. |
| `worker-delivery.ts` | `deliverToWorker` types a `[manager message]` line into a Docker worker's pane; `sendToWorker`, `approve` and `review-verdict` go through it. `checkWorkerPane` makes the pane checks for all: refuses a finished worker, the caller's own pane and a pane recorded for another unfinished worker (`otherWorkerOnPane`, the one shared-pane rule, also used by the worker tabs). Also the `close-worker` and pinned `finish-worker` gates. |
| `docker-reason.ts` | `dockerFailureReason`: the one rule for which line of a failed docker call a message shows. |
| `worker-coverage.ts` | `workerCoverage`: is a container worker covered: `host`, `unknown` (task not established), `refused` (config refused) or `known`. Used by the Step 1 line and the pre-claim hook. |
| `worker-question-gate.ts`, `worker-question-filing.ts` | Which questions a worker may ask the user, and the filing of a refused one. `step1ManagerQuestionNote` builds the Step 1 line's clause for a covered worker. |
| `worker-hook-proof.ts` | The proof that a container's hooks ran. |

## Manager and epic files

| File | What it holds |
| --- | --- |
| `manager-approval.ts` | Approval records, escalations, the user's answer, and the merge turn's commit hand-over (`410`). |
| `approval-record-files.ts` | The numbered record files' grammar (`386`). |
| `manager-channels.ts` | The `manager_channels` launch flag. |
| `manager-herdr-resume.ts` | `394`: herdr's stored resume command for a recorded manager, flag included. Behaviour: Herdr relay. |
| `manager-question-gate.ts` | `checkManagerQuestion`: refuses a menu question when `manager_plain_questions` is on. |
| `manager-review-label.ts` | `MANAGER_DIRECTION_CHANGE_LABEL`, read by both the seed and the workflow canvas. |
| `epic-boundary.ts` | `runEpicBoundary`: decides, claims and scopes an epic's start or end step. |

### Manager page

Display, resolution order and accepted limits: `managers-rail`.

- **Keys (`435`).** `resolveManagerTarget` (`manager-page.ts`) is the one resolver of a page key, for the page and
  the completions; it replaced `resolveManagerKey`. A key names an existing epic, or a non-epic manager's session
  (`<main checkout root>#session:<session id>`) that is live as a manager or still recorded by an epic or a
  lone-task scope; anything else is refused. Keep it strict: the target decides which pane gets typed text and
  approval keys. Every action finds the pane again from a fresh pane list (`lookUp`, `livePaneOf`), never from a
  kept pane id. `loadManagerCompletions` needs `herdr` in its options to resolve a live manager with no task.
- **When text is typed (`414`, `436`).** A reply while the manager waits or works (`replyRefusal`); a pick only while
  it waits and herdr's status is `idle` or `done` (`pickRefusal`), with no `AskUserQuestion` pending in the
  transcript. Both need a screen that clearly shows no menu (`screenMenuCheck` = `no-menu`): `menu`, `cannot-tell`
  and a failed read refuse. The pane is looked up once more just before typing, and another pane or session is
  `changed`. A menu can still open after that lookup.
- **The open question comes from a memory, not from one read (`436`).** After a channel event the SDK returns an older
  transcript view for a few seconds. `createQuestionMemory` (`manager-question-memory.ts`), one instance in main for
  the badge, the page and the pick, keeps a question open until newer evidence closes it. It never weakens a pick:
  the fresh read must still contain the question.
- **Absorbed messages are display only (`441`).** `manager-absorbed.ts` turns the user's messages that the manager
  read mid-turn into `user` rows for `conversationEntries`. They are never evidence of an answer or an approval: the
  question, reply, pick, menu and approval rules read only the SDK reader's `messages`. Authorship
  (`humanQueuedPrompt`) is judged by the entry's structure, never its text, and fails closed. An unreadable
  transcript adds no rows. Rules and limits: `managers-rail`, "Absorbed messages".
- **Worker tabs are read only (`442`).** `worker-conversation.ts` (guarded) shows each unfinished worker's
  conversation. Its `WorkerTarget` is never a `ManagerTarget`: no reply, pick, menu or approval function may take one.
  A Docker worker's kept transcript is untrusted input (`readKeptTranscript`), and a row whose author is not proven is
  never shown as the user's. Pane checks, sources and labels: [Manager page](sub-concepts/manager-page.md).

## Landing files

| File | What it holds |
| --- | --- |
| `landing-guards.ts` | Checks before a merge or report, `mergeTaskTrackers`, the path helpers. |
| `landing-plan.ts` | `planMerge`, `formatMergePlan`: the read-only `merge-plan` report. |
| `landing.ts` | Landing settings, lock waits, auto-commit, set-aside, conflict regeneration, `reachableFromDefault`. |
| `landing-user-files.ts` | Snapshot and restore of untracked and ignored files around a git step. |
| `worktree-teardown.ts` | The project's `worktree_teardown`, run before a task worktree is removed. |
| `teardown-run-files.ts` | The changed files of a Docker branch the teardown could run on the host. |
| `landing-record.ts` | What became of a task's branch. |
| `landing-pr.ts` | `planPrLanding`: the base branch and PR skill, checked before anything is pushed. |
| `merge-trust.ts` | `planTrust`, `planHostVerify`, `resolveMergeRuntime`, `classifyHostRun`, `decideFailure`. |
| `merge-turn-gate.ts` | `judgeHandedMerge`: the one merge the landing gate judges as a commit stop, for a Docker or host worker (whose HEAD may be detached at its branch's tip). `mergeTurnSteps` prints the order (`410`: a Docker worker checks its commit approval first and requests it only when the check fails). |
| `merge-turn-files.ts` | The merge turn and test record as files, for a stale container. |
| `lone-test-record.ts` | `recordLoneTestRecord`, `readLoneTestRecord`: the test record of a task in no epic (`420`), `.claude/maestro-tasks/tested/<task>.json`, git-ignored. Read only for a merge that runs as a host task, under `planHostVerify`; never for a Docker task, whose `planTrust` still finds no record and refuses. An unreadable one is `null`, so the suite runs. |
| `verify-command.ts` | `resolveVerifyCommand`: picks the check a merge runs, from `maestro.json` or a detected `verify` or `test` script. `summarizeVerifyOutput`: its short output, which always keeps a `SANDBOX SKIPS <n>` line (`420`), so a green run with skipped tests never reads as complete. |
| `rebase-guard.ts` | `checkRebaseWritable`, `snapshotForRebase`, `restoreAfterFailedRebase`. |

## Rules that hold across these files

**Trust**

- **A host worker is not isolated.** Its session can write the main checkout's branches, almost all of its
  `.git` and every folder granted in main's local settings. Its `settings.local.json` commit grant is not a
  boundary. Use a Docker worker when isolation matters. Probe record: `guard-design`.
- **What a worker can write proves nothing in its favour.** A container can edit the epic's state, the
  tracker and its test record. Whether a task ran in Docker comes from the launch record the host
  launcher writes under the user's home.
- **A fact that can't be read never passes a gate.** It is `null` or `unreadable`, and that refuses. It
  never means "no record", and a failed docker query never means "no images".
- **The token's value never reaches a log, an argument list or the app.** Only `readWorkerToken` returns
  it; `docker run` gets it through the environment. Worker secrets follow the same rule (Container).

**Approvals and questions**

- **Approvals live outside the repository** and are mounted read-only in the container. A gate accepts
  one only for its exact task, stop and commit. Pane text, `[manager message]` lines included, is never
  an approval.
- **Only the manager session's question hook records a user approval.** The epic CLI writes `manager`
  records and refuses anything on the escalation list.
- **The manager answers design and confidence questions, never by approval (`250`).** A covered worker's
  question is answered from its written proposal, `EPIC.md`, the ticket and the siblings (`answer` record).
  The user-only list still goes to the user first.
- **A covered worker's refused question is filed by the gate, not the worker (`338`, `342`).**
  `questionGateDenial` files each question of a call straight into the inbox, with no file in the worktree, and
  names the ids in the deny; it never throws. Questions are keyed by task and folded text, so a re-ask while one
  waits, or a retry after a part-way filing, returns the waiting id; an answered question asked again is filed
  anew. A `gateProjectConfig` refusal denies first, with no filing. When nothing could be filed, the old refusal
  text names the manual `question` command; when some were, the deny names the unfiled ones.

**Merging**

- **A merge request needs a clean task worktree (`365`).** `Merge request:` reports and
  `approval-request --stop merge` are refused while the task worktree holds any uncommitted line other than the
  two `isToleratedWorktreeStatusLine` accepts, the task's own `.claude/maestro-tasks/` files included. Both
  callers are in `plugins/maestro/scripts/maestro-epic.cjs`, not `epics.ts`; `maestro-task-status.cjs`
  `mergePreconditions` and `merge-plan` read the same function. The commit stop is not checked.
- **A Docker worker's merge runs only git on the host**, never a project command, except the default branch's own
  `landing.worktree_teardown` (`284`; Landing, "Worktree teardown").
- **A host worker takes the merge turn too (`315`).** A recorded, unfinished host worker (`isHostTaskWorker`)
  gets the merge turn and its conflicts go back to it, with no host rebase. Steps and approvals: Landing, "Host
  worker's merge turn". A task with no recorded worker keeps the host rebase.
- **A stale container never reads `state.json` for its merge turn, nor a replaced shared file's old text**
  (`385`, `391`): see Stale container.

**Code shape**

- **Most of these modules start no process.** Git, docker and pane runners are injected. The spawns are
  in `worker-launcher.ts`, `worker-delivery.ts` (the default pane runner and `herdrPaneCloser`) and
  `epic-boundary.ts` (read-only git); `test/isolation.test.ts` holds the allow-list. The container's own spawns
  belong to `plugins/maestro/scripts/maestro-worker-runtime.cjs`.
- **The app never builds or prunes an image itself.** It runs the same launcher command a user would, so
  the lock, the tag and the prune rules exist once.
- **Shared state is listed in round one (`388`).** A change that creates, reads or removes state shared between
  worktrees (a stash, a ref, a lock, a shared file) lists each way it can already exist, be missing or belong to
  another task, and what the code does in each. `388`'s stash took seven review rounds, one case each.
- **A Docker worker's done report is sent once (`428`).** When an end skill commits, the landing skill writes the done report after the commit, naming it, and no report goes out on uncommitted work. A refused or impossible commit sends a blocked report instead. The text is `DOCKER_REPORT_ONCE` in `runtime-instructions.ts` (`runtime report`); host text is unchanged.
- **Docker-only manager and landing text is read per worker (`374`).** Its home is the plugin's `references/`
  files (the manager's `containerized-worker.md`; `land-the-task`'s `containerized-worker.md` and
  `host-merge-turn.md`), chosen by each worker's recorded runtime (`show` and `reports` print
  `worker runtime: docker|host|not recorded`), never the live `worker_runtime`. A move keeps every rule; a
  reference a runtime reads alone must stand on its own. The orchestrator's own Step 8 merge text is printed by
  `runtime merge` (`runtime-instructions.ts`, `DOCKER_MERGE`, `HOST_MERGE`, `MERGE_STEPS`), not read from these files.

## Task scopes (`235`)

- A task scope's state is in `<main>/.claude/managed-tasks/<NNN>/`, and its worker is named `task-<NNN>`.
- `ready` lists only that task, with a cap of 1.
- `.claude/managed-tasks` sits in every list `.claude/epics` sits in, and in no list wider: `SHARED_WRITABLE_DIRS`
  (`worker-runtime.ts`) and `MAIN_CHECKOUT_SHARED_DIRS` (`worktree-write-guard.ts`).
- The approval folder for a task scope is named with a colon (`task:<NNN>`). Windows does not allow that in a
  folder name: a known limit, not checked there.

## Epic boundaries and manager start

- **A boundary run counts as claimed only when its scope file was written**, all inside one
  `updateState`. The git timeout (10 s) stays below the epic lock's stale age for that reason. `--force`
  re-runs only a boundary already claimed, and a run folder is never reused.
- **The epic's base is recorded at the first claim and never moves.** Without one, the end scope falls
  back to each task's landing commit, then to the touched surfaces.
- **Unacknowledged inbox files hold the end boundary back.**
- **The end boundary archives decided post-mortem items (`371`)** to `post-mortem-archive.json`, also on an
  `already ran` re-run; the outcome prints as a second line (`moved N`, or `NOT done` with the error). Details:
  Epics, "Post-mortem items (`252`)".
- **The channel flag takes a list, so it must come last** on the manager's command line. When two
  marketplaces qualify, the manager starts without the flag.

## Things that bite

- **An edit here reaches no worker until the plugin bundles are rebuilt.** This code only plans the
  container; a plugin script runs docker, from a bundled copy.
- **A project folder below the git top** breaks any check that mixes the two path bases (Landing code).
- **Docker-worker advice (`392`).** Under `MAESTRO_WORKER_RUNTIME=docker` no printed text names
  `maestro-sandbox-allow` or `/maestro-update`. A host step is a `! node <main>/.claude/scripts/…` line only when
  `trustedHostScript` finds the script on a read-only mount up to the main checkout; otherwise it is prose naming
  the main checkout. `install` and `uninstall` refuse in a container. Host-only text a container cannot print
  stays: the `docker-merge` line (`sandboxedSession()`), `advanceHelperFor`'s and the launcher's
  `--user-settings` advice, `UNREADABLE_LAUNCH_FIX`.
- **Skill wording is an input.** `classifyApprovalPrompt` recognises commit and merge prompts by their
  text, so rewording a landing skill can stop the gate seeing them. The manager page also reads an approval
  question's option labels.
- **`worker-delivery.ts` skips host workers**, and a refused merge reaches the worker only when
  `mergeOutcomeNotifiesWorker` says so. A failed delivery prints the line to type.
- **`close-worker` must run before `finish-worker`**, which drops the recorded pane id (Host commands).
- **The merge ignored-paths check skips OS junk (`331`).** `.DS_Store`, `Thumbs.db` and `desktop.ini` (exact case,
  files only) are never listed as would-be-lost; a folder of that name still is. See Claims.

## Related skills

- `task-queue`: the commands that call this code, and the epic, claim and tracker state it reads.
- `guard-design`: read it before changing a gate. It owns the merge-turn rule and the approval guard.
- `maestro-architecture`: the hooks that run the question gates and the approval guard.
- `maestro-config-model` (in `apps/maestro/.claude/skills`): the `maestro.json` keys read here.
- `managers-rail` (same place): the app's managers rail and manager page.
- `plugin-libs-parity` (same place): which bundle carries which file. Follow it after an edit.
