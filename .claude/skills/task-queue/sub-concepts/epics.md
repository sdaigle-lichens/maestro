# Epics (`084`, `085`)

An epic groups related tasks that several `/maestro` sessions run at once, coordinated by one
resumable `maestro-manager` session. A task in no epic behaves exactly as before.

**Epic files:** `EPIC.md` (goal, scope, open decisions, cross-task standing rules, unmerged merge-plan rows), `EPIC-decisions.md` (settled decisions and merged rows, moved there by the manager once every task they name has merged), `state.json`, `inbox/`.

## Design Brief (the decisions)

**Module:** `apps/maestro/src/core/epics.ts`, shipped to projects as the generated lib
`plugins/maestro/scripts/lib/maestro-epic.cjs` (entry `plugin-entries/maestro-epic.ts`) behind the
CLI `plugins/maestro/scripts/maestro-epic.cjs`. One job: epic state, membership, the report inbox and the post-mortem items (`252`).

**Interface:** `create | list [--json] | link | unlink | show [--json] | set-manager | add-worker |
remove-worker | finish-worker | close-worker | of | ready | report --task | note | review-request | review-verdict | reports | watch | ack | post-mortem-add | post-mortem-review | post-mortem-show | post-mortem-decide` (`085` added `note` and `list`'s manager and
backlog columns; `100` added `of`; `125` added `ready`; `132` added `review-request`/`review-verdict`; `158` added `boundary`; `176` added `watch` and `add-worker --pane`; `180` added `finish-worker`; `280` added `close-worker`). Callers never see the lock, the file layout or the id
scheme.

**Decisions**

- **The tracker is the only source of membership.** A task joins an epic through the `epic` field of
  its `status.json` entry. The epic keeps no task list, so there is nothing to drift. Every rebuild
  path (`tasks.ts` `buildStatusMap`, the CJS twin's `buildStatusMap`, `sync`, `markDone`) preserves
  `epic`; `setTaskEpic` rereads and writes only the named entries, all-or-nothing (a missing task
  writes nothing).
- **Session names, never addresses.** `state.json` stores the manager and worker NAMES. An address
  belongs to one process and changes on restart; the manager rediscovers live sessions by name with
  `ListAgents` each time it opens or resumes.
- **The CLI fills in the caller's own name (`113`).** Sessions are named from their id
  (`maestro-<id8>`, `maestro-mgr-<id8>`, or a user-set custom title kept as is) by the
  `maestro-session-name` hook, which re-applies it on restart, so a restarted session keeps its
  name. `create --manager`, `set-manager` (name now optional), `report --from`, `note --from` and
  `ack --by` record the caller's stored name (`ownName()` → `storedSessionName`) in preference to
  the passed one, which is only a fallback. `add-worker`, run by the manager FOR a worker, prefers
  the caller's stored name only when the caller is a worker and not this epic's manager, else the
  `--task` claim's name (`taskClaimName`), else the typed name. This replaces `102`'s
  compare-with-`ListAgents`-then-`set-manager` step before every ack. `201`: a generated name
  (`maestro-<id8>`, `maestro-mgr-<id8>`) from the caller or the claim never replaces a typed name.
  `show` prints a `name mismatch` line when a recorded worker's name differs from its live claim's
  name (`EpicTaskView.nameMismatch`), because the reports arrive under the claim's name.
- **A failed send is not a gone manager (`102`).** `report` and `note` print a `sendFailedHint` after
  the "message the manager" line: on a failed `SendMessage`, run `ListAgents`; if exactly one session
  plausibly matches, ask the user before messaging it; never conclude the manager is gone from one
  failed send. The saved file is the delivery. Not printed when no manager is recorded.
- **Durable inbox plus acknowledgement.** The done step's `report` writes
  `.claude/epics/<slug>/inbox/rNNN-<task>.md` and a `report` log entry. The manager acknowledges with
  `ack`; the entry is the only delivery proof (cross-session messages have none). A report written
  with no manager survives and is listed unacknowledged on resume. Ids never repeat.
  - `171`: a new id is one past the highest used in the log AND in the inbox file names, because a
    git reset of the committed `state.json` can drop a log entry while its file stays. Inbox files are
    written `wx` (never overwrite), under the epic lock.
  - `171`: an ack records the entry's `file`, so it covers exactly that entry. An id shared by two
    entries is refused, listing each entry's handle (`r009-167`), and must be acked by handle or file
    name. `show`/`reports` print the handle.
  - `171`: a report or note file no log entry names is listed as an orphan, and `ack` re-logs it first.
  - `171`: `withLock` writes an owner token and releases only its own lock.
- **Worker runtime in `show` and `reports` (`374`).** `show` prints `worker runtime: docker|host|not recorded` under each task (`EpicTaskView.workerRuntime`, also in `show --json`); `reports` prints the Docker line under a Docker worker's entries, with the manager's reference to read. Both use the runtime recorded at launch (`EpicWorker.runtime`), never the live `worker_runtime`. Code: `epics.ts` (`DOCKER_RUNTIME_LINE`).
- **Launch failures (`355`).** A launch the host launcher refuses before the container starts (no token, a stale or missing image, secrets, services, a missing plugin) writes one `launch-failed` entry: `inbox/fNNN-<task>.md` (prefix `f`, `EpicLaunchFailedEntry`, `writeLaunchFailed`, `launchFailedText`). It holds the reason, the printed message and the recovery steps. It is never a report, never counts as done and never feeds the landing. One unacknowledged entry per task and reason; a repeat adds nothing. `reports`/`show` count it and `ack` clears it; orphan recovery reads prefix `f` with `Reason` and `Worker` headers. The channel's `kind` list names `launch-failed`.
- **Write discipline.** All `state.json` writes go through `updateState`: mkdir lock (5 s wait, 15 s
  stale), reread fresh, atomic rename. The tracker write is read-then-rename without a lock, so it is
  safe for sequential writers, not for overlapping ones (four simultaneous `link` processes lost
  updates when tried). Do not claim otherwise.
- **Epic dir lives in the main checkout** (`mainCheckoutRoot`), like the queue, so worktree runs
  and the manager see the same epic.
- **A manager's message is never the user's approval.** Stated in the `maestro-manager` skill and
  the orchestrator template's PRINCIPLES.
- **No epic, no cost.** `report` checks for an epic before reading stdin and exits 0 saying the task
  belongs to none.
- **The report is a step, not a memory (`100`).** `maestro-task-status.cjs done` prints the exact
  report command (`reportCommandFor`: epic slug, manager name or "no manager recorded",
  `report --task <t> --from "<claim session name>" --file -`); nothing is printed for a task in no
  epic. `201`: in a container the printed step says to wait and send no SendMessage (the manager reads
  only the inbox file); the host wording is unchanged. The orchestrator's Step 6 "Report to the epic" runs it (end skills is Step 7, worktree merge
  Step 8). `done` deletes the claim, so the name is read first and baked into the printed `--from`.
- **The report guard (`170`, `checkReportCommit` in `landing-guards.ts`).** A report that declares the
  task done (tracker `done`, or an `Outcome:`/`Status:` done line) is REFUSED, exit 1, nothing written,
  unless it names an existing commit:
  - while `task-NNN` has commits the default branch lacks: a commit on that branch, not already on the default branch;
  - otherwise: a default-branch commit whose message names `task-NNN` or the task file (the
    `Merge task-NNN (...)` commit `merge` writes, or a squash, hand merge or fast-forward naming the task).
  The refusal says what is missing (no SHA, no such commit, or not on the branch).
- **Unset `origin/HEAD` (`182`).** With no default branch every done report is refused, even when
  `task-NNN` has commits of its own: nothing measures the branch against a base. The refusal names
  `git remote set-head origin --auto` or `git remote set-head origin <branch>`. Maestro never falls back
  to `main` or `master`. A dangling `origin/HEAD` (set, but naming a branch that does not exist) gets
  no set-head hint; known, not handled.
- **Sender fallback.** `report` without `--from` uses the claim's `session_name`
  (`claimSessionName` in `claims.ts`), else leaves the sender unset. `201`: `senderOrClaim` treats a
  non-string sender (a bare flag parsed as `true`) as not passed, so it never reaches `.trim`.
  `approval-request` with no session name and no claim name refuses, naming `--from`.
- **`of <NNN-task.md>`** prints the task's epic slug, or nothing when it is in none (`epicOfTask`); `303`: a missing or unparseable tracker, or a task it does not list, exits 1 with one stderr line naming the tracker path (or the task) (`epicOfTaskStrict` over `readTaskTrackerStrict`, used only by `of`; every other reader keeps the lenient `readTaskTracker`);
  a script's cheap "is this in an epic?" check.

**Alternatives rejected:** a task list inside the epic file (second source of truth); storing session
addresses (stale on restart); a hand-written CJS twin of `epics.ts` (a third parity pair; the lib is
generated instead).

**Claims:** `claim` stores `session_name` in the claim file, the stored session name first and
`--name` only as a fallback (`113`); a nameless claim works and shows as `(unnamed)`. See [Claims](task-claims.md).

## Cross-epic notes (`085`)

Several managers can run on one project, one per epic. A manager notifies another epic's manager
through that epic's inbox, never through a message alone.

**Interface**

- `list [--json]` prints `<slug>  manager: <name|(none recorded)>  unacknowledged: N`
  (`listEpicSummaries`).
- `note <to-slug> --from-epic <slug> [--from "<name>"] [--subject "..."] --file <path>|-` writes
  `inbox/nNNN-from-<epic>.md` and a `note` log entry (`{id, from_epic, from?, subject?, file, at}`) in
  the RECEIVING epic's `state.json`, then prints the manager name to message, or that none is
  recorded and the note waits for a resumed manager.
- `ack` takes `rNNN` and `nNNN`, or (`171`) a handle (`r009-167`) or file name; `show`/`reports` list unacknowledged reports and notes together,
  oldest first (`unacknowledgedReports` returns both, typed `EpicInboxEntry`).
- `250`: a covered Docker worker's non-approval question goes to its manager. `question --task <t> --file <f>` writes `inbox/qNNN-<task>.md` and a `question` log entry (`{id, task, file, source?, at, from?}`); `show`/`reports` list it with the other inbox entries and `ack` refuses it. `answer --task <t> --file <f> [--id <qNNN>]` logs an `answer` entry (`{id, task, text, at, by?}`), writes `.answers/<id>-<task>.json` and adds the text to the task file's `## Manager answers` section. `answer-check --task <t>` prints the recorded answer (exit 3 while waiting, 4 when no question exists). An answer is never an approval. Design-option and confidence questions are answered by the manager from the worker's written proposal, through this same `answer` path. Types: `EpicQuestionEntry`, `EpicAnswerEntry` in `epics.ts`.
- `132`: `EpicInboxEntry` also covers a `review` entry (`mNNN`, `{task, round, file, at, from?}`,
  `file` relative to the main checkout) from `review-request`. It is listed until a `verdict` log
  entry (`{id, task, verdict, effective, capped?}`) names it or a newer request for the same ticket
  supersedes it; `ack` refuses it. `m` is a third independent counter. The redirect cap (1 since `150`) and the
  worker's side are in `maestro-architecture`'s **Manager review** section.
- `show` adds **cross-epic dependencies**: tracker `blockedBy` edges with exactly one end in this
  epic (`blocked by` / `blocks`; the other side is another epic or no epic), blocker not done.
  `TrackerEntry` gained `blockedBy` for this.

**Decisions**

- **Route check before the body.** `checkNoteRoute` refuses an unknown receiver or sender, or a note
  to the sender's own epic, before stdin is read, same rule as `report`: a refused call must not
  block on held-open stdin. An empty body is refused after.
- **Separate counters.** `n` and `r` ids are numbered independently and never repeat; a note id
  belongs to the receiving epic only (the sender cannot ack it).
- **Note first, message second.** Same durability as a report: the file is on disk before any
  `SendMessage`, so a note to a stopped manager is listed unacknowledged on its resume.
- **A note is a teammate's request, never the user's approval**, and a manager never edits another
  epic's tickets; it asks that epic's manager.

**Policy: what affects another epic** (acceptance criterion 3, user-approved)

| Kind | Examples | Who detects it |
| --- | --- | --- |
| Shared Maestro setup change | agents, skills, workflows, rules, handoff templates, `maestro.json`; applying team-meeting changes | The manager, which makes the change: `EPIC list` + `EPIC show` before applying |
| Ticket change crossing epics | add/remove a `blockedBy` edge to/from another epic's task; re-block a task another epic depends on; link/unlink a task another epic owns | The manager; `show`'s cross-epic dependencies names the affected epics |
| Finding about a file or module another epic's tasks touch | a shared module turns out fragile | Manager judgment or user flag: tasks don't declare files, so auto-detection would be noise |

**Alternatives rejected:** reusing the `report` kind for notes (breaks report→task); plain
`SendMessage` (lost while the receiver is down); a project-wide bus (a second inbox); auto-detecting
file overlap.

## Spawning workers: `ready` (`125`)

Before the first spawn the manager makes sure `EPIC.md` holds a merge-plan table (`145`): one row per task not merged yet, with merge order, base branch, the version-file owner and the shared touched surfaces. Spawning follows that order. `ready <slug> [--cap <n>] [--json]` is the manager's spawn list (`readyTasks`, `formatReady`). The
`maestro-manager` skill runs it, then opens one herdr tab per `[spawn]` task (`herdr tab create`,
`herdr pane run <launch command>`, then `add-worker --task`); without herdr, or outside a herdr pane
(`HERDR_ENV` not `1`), or with `herdr status server` not printing `status: running`, it prints the
commands instead. The spawn commands never touch herdr; `close-worker` (`280`) is the one epic command that calls `herdr pane close`. With `auto_spawn_workers` on (`251`) the manager starts the `[spawn]` tasks without asking, on open or resume and when a finished task frees a slot; off, it asks first. Under the Bash sandbox the herdr calls need
the opt-in `maestro-sandbox-allow.cjs --herdr` entries (`127`; offered by install and update, never
default, since `herdr pane run` escapes the sandbox) — see `installing-maestro`.

Each unfinished epic task (tracker `epic === slug`, oldest first) lands in exactly one bucket:

| Bucket | Rule |
| --- | --- |
| `running` | A **live** claim (`readClaims` → `live`). Wins over a recorded worker. |
| `pending` | A worker recorded with `add-worker --task` and no live claim: spawned, not started, or its claim aged out. |
| `ready` | Tracker `ready` **and** every `blockedBy` entry the tracker knows is `done` — a hand-edited stale `ready` never spawns a blocked task. Blockers in other epics or none count too. |

`319`: each `readyTasks` entry carries `prepareWhy`. `formatReady` prints it under step 1 when the prepare line is
not the protected installed copy (the reason it fell back to the project copy, e.g. the installed plugin is too old).

A fourth list, `waitingOnMerge` (`146`), holds tasks whose blockers are all done but at least one is
`unmerged` (see [Task files](task-files.md)); it is never spawnable. `formatReady` prints each as
`waiting on merge: <blockers> done but not merged (run merge or mark-merged)`. `ready` is not given
to it, so the manager must merge the blocker (or `mark-merged` after a hand merge) first. A blocker whose
`landing` is `pr-opened` (`192`) is shown as `waiting on merge: PR <url> open (<blocker>)` instead; the
manager waits until the user has pulled, then runs `mark-merged` (with `--merged-as <sha>` for a squash or
rebase merge).

`slots = max(0, cap − running − pending)`; the text marks the first `slots` ready tasks `[spawn]`,
the rest `[waits for a slot]`. The cap is `max_parallel_workers` from `maestro.json` (`251`, default 5, read by `resolveMaxParallelWorkers`); `--cap` wins over it and must be an integer ≥ 1. `DEFAULT_SPAWN_CAP` is that default (5).

- **`pending` is the double-spawn guard.** Without it a worker that has not claimed yet looks ready
  and a second one is spawned for the same task. A worker that never starts holds its slot until
  `remove-worker`.
- **Names and commands are derived, not stored.** `workerNameFor` → `<slug>-<NNN>` (or
  `<slug>-<basename>` with no number); `launchCommandFor` →
  `claude -n '<name>' [--model '<m>'] '/maestro .claude/maestro-tasks/<task.md>'`, POSIX
  single-quoted, run from the task's worktree since `204` (see [Host workers start in their task worktree](#host-workers-start-in-their-task-worktree-204)); `--model` is the project's `worker_model` (`134`, `resolveWorkerModel`), omitted
  when unset. The
  `maestro-session-name` hook keeps a `claude -n` name (`113`).
- **`cwd` is `mainCheckoutRoot`**, so run from a worktree it still prints the main checkout (as
  `main checkout:`; each task prints its own `launch from`, `204`). It is not where host workers launch.
- **One launch path in ignored mode (`222`).** A host task marked `copiesIgnoredTask` gets
  `IGNORED_LAUNCH_NOTE` on its `launch from` line: the prepared worktree is the only launch path, never
  the main checkout (which has no task worktree and no commit grant).
- **The docker runtime (`175`).** With `worker_runtime: "docker"` in `maestro.json`, `launchCommandFor`
  prints `node .claude/scripts/maestro-worker-runtime.cjs run --name '<name>' [--model '<m>']
  '.claude/maestro-tasks/<task.md>'` instead; the herdr steps do not change. `run` (in
  `worker-runtime.ts`, wrapped by `maestro-worker-runtime.cjs`) starts `docker run -it --rm --init` with:
  - the repo bind-mounted at its host path, **read-only** (`256`), with the shared folders a container's scripts write laid back writable, one whole-folder mount each (`SHARED_WRITABLE_DIRS`: `.claude/maestro-tasks`, `epics`, `managed-tasks`, `channels`, `maestro_sessions`, `maestro-metrics`, `logs`; never a per-file mount, because the records are renamed over and a rename over a file bind mount fails; the launcher creates a missing folder first so docker never creates it root-owned). Everything else in the main checkout (source, docs, `.claude/skills`, nested `.claude` folders, root config files) refuses writes with "Read-only file system". The launcher sets `MAESTRO_WORKER_WORKTREE`, and the injected worker note tells the agent to write the same relative path under it. The writes behind the list are in `.claude/maestro-tasks/notes/256-main-checkout-writes.md`. Host workers are unchanged. The live container check is not yet run. Still mounted read-only over the repo: `.claude/settings.json`, `.claude/settings.local.json`
    (a copy with its `hooks` section removed), `.claude/scripts`, `.claude/hooks`, `.git` (`189`),
    `.git/hooks` and `.git/config` mounted read-only over it; `189`: `.git/objects`, `refs`, `logs`,
    `lfs` and `rr-cache` mounted writable again (`GIT_WRITABLE_PATHS`). `281`: `.git/worktrees` is mounted read-only, and only the worker's own `.git/worktrees/<name>` is mounted writable over it (a later mount wins, as the ref guard does). The agent's container never gets a writable `.git/worktrees`: `workerMounts` throws when the own entry does not exist. Only an agent-free launcher step (prepare, which runs `git worktree add`, and install) may mount it writable, and only while the own entry is missing. The launcher fails rather than start the agent without its entry. The own entry is accepted only when its name equals the worktree folder name AND its `gitdir` back-pointer resolves to that worktree's `.git`; otherwise the launcher refuses (fail closed), and so does a git numeric-suffix collision name. `186`: the settings copies also drop
    `permissions.blockReadsOutsideWorkingDirectories` (`liftReadBlock`, `filterSettingsLocal`); a `true`
    in any settings scope wins, so no override can lift it;
  - the task's `<repo>-task-N` worktree mounted at its own path, so it exists on both sides. `186`: the
    launcher creates that empty mount point and removes it on exit when still empty (kept when docker
    exits 125 and the path already existed, since a running worker may own it). Inside the container,
    `worktree` accepts the empty directory and creates the worktree with `--no-track` (`.git/config` is read-only);
  - `CLAUDE_CODE_OAUTH_TOKEN` read from `~/.config/maestro/worker-token` and passed by environment
    name only, never printed or put in argv. A missing file stops the launch before any container starts.
  - `MAESTRO_WORKER_INSTALL_FOLLOWS=1` (`220`): set only on the prepare step (`workerPrepareArgs`), which runs only when
    the launcher's own in-container install follows. `worktree` then prints one line in place of the host-only
    "install the dependencies yourself" STOP block; every other run keeps the block.
  - Git environment (`281`). `GIT_CONFIG_COUNT`, `GIT_CONFIG_KEY_n` and `GIT_CONFIG_VALUE_n` set `gc.worktreePruneExpire=never` on prepare, install and run (`containerGitConfigArgs`), so `git gc --auto` never prunes a registration that looks missing.
  - `--settings` (`184`; `186`: `containerSettingsOverride(additionalDirectory, statusLine, hooksRoot)`; `283`: the host's `statusLine`, see `maestro-architecture`): the container's claude starts
    with `sandbox.enabled: false` (the container has no Bash sandbox) and the task worktree in
    `permissions.additionalDirectories`. It does not touch the read block (see the mount bullet above).
    Host launches never get it. `406`: the override also carries every protection of the managed file
    (`managedSettings()`, so a remote managed settings that outranks the file does not drop them), Maestro's
    hooks by absolute path, and `disableAllHooks: false`. `272`: the managed settings baked into the image add `claudeMdExcludes` for
    `.claude/rules/guardrails.md`, and `run` sets `CLAUDE_GUARDRAILS=off` for the hook; see `maestro-architecture`'s `sub-concepts/hooks.md`.
  - Proof that hooks run (`406`). In a Docker worker the start step refuses without the session-start hook's start mark, and `approval-check` and `approval-request` refuse the commit stop without a tool call logged in the last two minutes. The refusal says to stop and report to the manager. Limits: [Container](../../workers-and-landing/sub-concepts/container.md), "Proof that the hooks run".
  - Git state (`189`). `.git` is read-only, so a stale container view cannot rewrite the main checkout's index or
    `HEAD` (the worker's own `.git/worktrees/<name>` entry aside, `281`). Accepted limits (verified by tests only; the live check waits for the next Docker trial): branch
    refs stay writable (any branch, the default branch included; convention only); agent-typed git reads can
    see stale state; files the host replaces by rename (`status.json`, task files) can stay stale. In a
    container `merge` and `switch-back` refuse before any git call and print the host command; `worktree`
    starts from `MAESTRO_WORKER_BASE` (the host's default-branch commit at launch); an approval check without
    `--commit` compares against the task worktree's `HEAD`.

  The herdr socket is never mounted: pane input from the manager stays the only control channel.
  `image` builds the per-project image, tagged by a hash of the enabled plugins pinned to their host
  versions, the npm packages the hooks need, the Claude Code version, the uid/gid and the project path.
  `184`: the image also carries a `maestro.worker.inputs` label (the tag inputs as JSON). A launch with no
  image names the inputs that changed since the project's newest labelled image (`missingImageMessage`);
  an image built before `184` has no label, so the message is the plain "build it first" line.
  **Not yet proven in a real container:** the in-container inbox-write prompt (unverified; left for task
  177's Docker run), plugin loading, worktree trust, the disabled sandbox and the read-block lift (`186`). Each stays unverified until
  a real worker run records it in the task's report.

## Container dependencies and full verification (`216`)

- **Order at start.** `prepareContainerDependencies` (in the plugin's `maestro-worker-runtime.cjs`) first runs `worker-worktree` in a throwaway container (`workerPrepareArgs`; git refuses a worktree over a mount point), then runs the install (`workerInstallArgs`) with each package folder of the worktree mounted over its `node_modules` (`moduleMounts`). The worker's own run adds the same mounts.
- **Folders.** The host folder is `~/.cache/maestro/worker-modules/<project>-<hash8>/<worker>/`, one subfolder per package: `root` for the repository root, else the package path with `/` written as `__`. Package folders come from `pnpm-workspace.yaml`, else package.json `workspaces` (`workspaceModuleDirs`). The host's own `node_modules` is never mounted over.
- **Install command.** `installCommandFor`: pnpm `install --frozen-lockfile` with `--store-dir /pnpm-store`; yarn `install --frozen-lockfile`; npm `ci`. Only pnpm gets the store volume (`pnpmStoreVolumeName`).
- **Skip and failure.** `MAESTRO_WORKER_NO_INSTALL=1` skips the step. A failed prepare starts the worker with no container-only dependencies; a failed install starts it with whatever was installed. Both print a `maestro worker:` line. A prepare that prints a NOT ready line stops the launch instead (`329`): no install, no container.
- **Timing.** Each start prints the worktree time, the install time and the total on stderr. No before/after figures are recorded yet.
- **Cleanup.** `finish-worker` removes the worker's modules folder (`removeWorkerModules`).
- **Image.** Layout 9 installs `rust-just@1.59.0` (`JUST_NPM_PACKAGE`, `261`) when the project has a justfile. To be confirmed by a host image build.
- **Unverified (tests only, no real container run yet).** `just verify` inside a container, store reuse by a second worker, the host verifying the same worktree after a container did, and the `check-worker-verify` real-Docker check. `worker-modules-216.test.ts` and `worker-launcher-lib-216.test.ts` cover the arguments, mounts and that every `rt.<name>` the launcher uses is exported.

## Finishing and pruning workers (`180`)

- **`close-worker <slug> <name>`** (`280`, `closeWorkerPane` and `closeReport` in `worker-delivery.ts`) closes a
  merged Docker worker's recorded herdr pane (`herdr pane close <w<n>:p<n>>`), so the manager needs no user
  step. It runs after the merge is recorded and before `finish-worker`, and changes no record. It refuses, naming
  the reason and the fallback, for a host worker, an unreadable or host launch record (in a sandboxed session an unreadable one names `/maestro-update`, which adds the launches folder to the sandbox's allowed reads, `327`), a task not recorded as
  merged, no pane, a pane id that is not `w<n>:p<n>`, a session outside herdr, the manager's own pane, a pane
  another unfinished worker holds, and a close herdr refuses or cannot be reached for. A close herdr was not
  reached for (a sandbox block, for one) prints one `!` command for the close, `finish-worker` and `prune`. Only this gate requires `w<n>:p<n>`;
  the shared `isValidPaneId` is unchanged. A missing launch record with an epic that records the worker as Docker still closes (task 280, kept by `327`). Whether the post-mortem was recorded is enforced by the skill text
  only, not the code. What a running container does when its pane closes is not confirmed yet; it is watched
  on the first real use.
- **Compose services (`287`).** `finish-worker` removes the worker's compose project (containers, volumes, networks) before its worktree step, even when the worktree is kept. `prune` removes the services of a worker no longer recorded (stopping them if they run) and keeps a recorded or running one. A normal exit stops them and keeps data. `close-worker` must run before `finish-worker`, which drops the pane id. Mechanism: `workers-and-landing`'s container sub-concept.
- **`finish-worker <slug> <name>`** (`maestro-epic.cjs`, `finishWorker`) records a worker whose session the
  user confirmed stopped, or whose pane `close-worker` closed. It sets `EpicWorker.finished_at` and drops `pane`. `showEpic` moves it to
  `finishedWorkers`, so `show` no longer lists it as active; `readyTasks` stops counting its task as recorded.
- **`prune [--dry-run]`** (`maestro-worker-runtime.cjs`, `planPrune`/`formatPrune` in `worker-prune-plan.ts`) removes stopped worker
  containers and this project's superseded worker images. An image is removed only when its `maestro.worker.project`
  label (`PROJECT_LABEL`, set by `image`'s build) matches; an unlabelled image is listed as `skipped` with its
  `docker rmi` line, never removed. Exit codes: 0 when Docker is absent (host workers) or unreachable (the
  printed line says nothing was checked); 1 when a removal is refused or a docker query fails (each is named).
- **`--init`** (`workerRunArgs`) puts a reaping init at pid 1 so orphaned children do not linger as zombies.
- **Image layout 7** (`imageTagInputs`): the marketplace copy baked into the image leaves out `.claude/epics`
  (`isMarketplaceExcluded`); a worker reads the live epic through the bind-mounted repository.

## Resuming a stopped worker (`188`)

- **Transcript folder.** A containerized worker's conversation lives on the host at
  `~/.cache/maestro/workers/<project>-<hash8>/<worker>` (`workerTranscriptDir`), bind-mounted over the
  container's `~/.claude/projects/<repo key>` (`containerTranscriptDir`). Only that folder is mounted: no
  `~/.claude.json`, plugins, settings or token is written there. A plain folder, not a named volume, so
  cleanup is an `rm` and it stays apart from `~/.config/maestro`.
- **Resume mode.** `run --name <worker> --resume <task.md>` starts `claude --resume <session id>`, taking
  the newest `<id>.jsonl` in the kept folder (`resumableSession`). With no kept transcript it exits before
  docker is touched.
- **Code Mode on resume (`264`).** A fresh launch saves its Code Mode as `maestro-code-mode` (`on` or `off`) beside the
  kept transcript, before docker runs, so a fresh launch that then fails still updates it. A resume takes that saved
  value first, then the epic worker record's `code_mode` (first-write-wins, so it can be stale; a resume never writes
  it), then `maestro.json`. It prints `resuming with Code Mode on|off (from the kept conversation | the epic worker record | maestro.json)`;
  a resume whose docker run exits non-zero also prints `resume failed: if Claude refused over Code Mode, this launch used Code Mode on|off from <source>`.
- **Hint.** `ready` and `show` print `resumeCommandFor`'s command for a containerized worker whose transcript exists.
- **Adoption fallback** (`worktree-adoption.ts`: `worktreeHolders`, `adoptionVerdict`). A new session may take
  over the task's worktree only when git lists it as a registered worktree of the task's branch and no holder
  is live. A holder is a session whose worktree pointer names that path, or the task's claim holder. A live
  holder blocks adoption. **Deviation from the ticket:** adoption is keyed on the task's worktree and branch,
  not on the worker name.
- **Cleanup.** `finish-worker` on a docker worker removes its transcript folder (`removeWorkerTranscripts`).
- **Not proven on a real container.** `claude --resume` in a fresh container with only the transcript folder
  mounted, and the launcher's resume path, are covered by tests only. Two new sessions adopting one worktree at
  the same moment are not locked against each other. Worker names are sanitized into the folder name
  (`safeSegment`), so two different names can map to one transcript folder.

## Worker image lock, readiness and recorded settings (`181`)

- **Image lock.** `image` (build) and a real `prune` take one exclusive lock per project (`worker-lock.ts`,
  used only by `maestro-worker-runtime.cjs`). The directory is `~/.cache/maestro/workers/<project>-<hash8>/.locks/worker-image` (`271`; it was `~/.config/maestro/locks/worker-image-<label>`),
  keyed on the MAIN checkout, so a worktree and a second manager share it. It sits in the project's workers cache folder and in
  no directory a container mounts, so a worker cannot see or release it. A lock an older plugin left in `~/.config/maestro/locks` does not serialise against this one during the upgrade (accepted, `271`).
- **Waiting.** `mkdir` is the atomic step; `owner.json` (`pid`, `kind`, a random `token`) is the lock. A waiter
  polls every 500 ms for up to 45 min, then exits naming the holder. Once it holds the lock it re-checks the
  image, so a second build reuses the first one's image.
- **Stale recovery.** A holder whose pid is gone is taken over: the directory is renamed aside (one waiter
  wins) and put back if it turns out to be a different, live lock. A directory with no readable owner for
  5 s is a crash between `mkdir` and the owner write.
- **Release** removes the directory only while its `token` is still the caller's; an exit hook releases on `fail`.
- **`prune --dry-run` takes no lock.** It only lists.
- **Readiness on `/maestro`** (`worker-readiness.ts`, probe in `worker-launcher.ts`), computed in the main process:
  the daemon line is `docker info` with an 8 s timeout (reachable, or the one-line reason); the token line is
  `~/.config/maestro/worker-token` existence only, via `stat`. The file is never opened, so its contents
  never reach a log, IPC or the page.
- **Recorded settings.** `addWorker` records `runtime` and `manager_approval` on the `EpicWorker` at first
  record (`??=`). `recordedManagerApproval` returns the value for the task's active worker, or null.
  `gateManagerApproval` is false for a host worker, else the record, else the live `maestro.json` value
  (only for a worker with no record).

## Containerized workers: inbox, `watch` and pane replies (`176`)

A containerized worker is not in `ListAgents` and has no `SendMessage` route to its manager. Its
`report`, `note` and `review-request` print "no message is needed" instead of the SendMessage and
ListAgents lines (`deliveryWords`, `reviewDeliveryWords`), chosen by `isContainerWorker` from
`MAESTRO_WORKER_RUNTIME=docker`, which the launcher sets. A host worker keeps its `SendMessage` line as a
second path (`247`): the doorbell announces the saved file, but a worker cannot tell whether its manager's
doorbell works.

| Piece | What it does |
| --- | --- |
| `watch_epic` (MCP tool of the `epic` server, `246`) | Not a CLI command: the doorbell. Starts a 5 s poll of the epic's inbox, returns the channel flag state and every waiting entry, and sends one channel event per new unacknowledged entry (`newInboxViews`, same rules as `watch`). `247`: each call also sends one `kind="test"` event whose id the result names; the doorbell counts as working only when that event reaches the manager, never from the flag. When it does not, the `watch` loop is the fallback. |
| `watch <slug> [--for s] [--interval s]` | Read-only. Prints an `inboxPointer` line for each unacknowledged report or note and each unanswered review request, already-waiting ones first, each once per run (`newInboxAnnouncements`). Default 25 min, capped at 29 min (under Monitor's 30); a manager whose doorbell does not work re-arms it (`247`). An acked entry is never announced. |
| `add-worker ... --pane <id>` | Records `EpicWorker.pane` (`state.json`, optional; `isValidPaneId`). `show` prints `(pane <id>)`. |
| Manager reply | `send --task <task.md> --file <message file>` (`326`, `sendToWorker` in `worker-delivery.ts`): types one `[manager message] <text>` line into the recorded pane (a leading marker in the file dropped, whitespace folded). Manager only (the approval guard's manager-only subcommand check), host only; refuses a host worker, no or invalid pane, the manager's own pane and another worker's pane (`close-worker`'s checks), exit 1 for anything but delivered. The manager never runs `herdr pane run` with a message: the approval guard reads the quoted line as a command and refuses it. A NOT-delivered result (here, `review-verdict`, `answer`, `merge`, `merge-turn`) hands the user one `!` line. The worker receives it as typed input. |
| `MANAGER_MESSAGE_MARKER` (`[manager message]`) | Pane input looks like user typing, so the marker says a manager wrote it. A worker never counts marked text as approval; a human review still prompts in the worker's own pane. |
| Review fallback | A containerized worker with a recorded manager does not fall back to a human review because the manager is missing from `ListAgents`. Host workers keep the old fallback. |

**Image plugin coverage (`176`).** `gatherImageSpec` now includes the user-scope enabled plugins from
`~/.claude/settings.json`, baked into the image as its own `user-settings.json` (`userSettingsJsonFor`;
image layout 4 in `imageTagInputs`). A local-directory marketplace is repointed to its baked copy, and a
pin whose install directory is gone is refused like an absent plugin. Before a worker starts, `run`
executes `imagePluginProbe` in the image; `parseProbeOutput` lists what is missing, and
`missingPluginMessage` refuses and names the plugin and the fix (rebuild; `docker image rm <tag>` when
`image` reuses it). The probe checks presence only: that the directory exists and the baked settings
enable the id. It does not show that Claude loads the plugin.

## Worker image toolchain and refresh wording (`179`)

- **Toolchain, read from the project (`detectToolchain`).** The image carries the package manager
  pinned in `package.json` `packageManager` (corepack for pnpm/yarn, npm otherwise;
  `packageManagerInstall`), python3 always (hook scripts call it), the playwright version and browsers
  a `vitest.config.*` using playwright names, and apt packages named in `verify_command` (`make`).
  The toolchain feeds `imageTagInputs` (layout 7), so a changed pin rebuilds the image.
- **Git identity** is not an image input. `run` passes `GIT_AUTHOR_*`/`GIT_COMMITTER_*` as environment
  at launch (`dockerLaunchCommandFor`), so no layer holds it.
- **`claude` CLI** is installed in the image as before; the worker's own flow calls it.
- **`pnpm refresh:runtime` in a container (`258`).** A containerized worker asks, once and before its commit stop, for `pnpm --dir <its task worktree> refresh:runtime` on the host (`.claude/scripts` and `.claude/settings.json` are read-only there), then re-runs the parity test and the affected tests, not the full verification (`298`). The full instruction is written only in land-the-task step 5; the orchestrator template keeps one pointer line to it. When several workers' requests wait at once, the manager asks the user once with one `!` line joining each worktree's command with `&&`, in merge-plan order (`372`). `refreshRuntimeWords()` exists in `worker-runtime.ts` but has no caller, so it is not the instruction path. Host wording is unchanged.
- **Real-Docker check.** `apps/maestro/scripts/check-worker-verify.sh` (user-run, `! bash ...`) builds
  the image and runs `verify_command` in it. Not yet run for this change.

## Manager approval for containerized workers (`177`)

Opt-in: `"manager_approval": true` in `maestro.json` (absent or any other value is off). It applies only
to a containerized worker (`managerApprovalApplies`): a host worker always asks the user.

| Piece | Where |
| --- | --- |
| Record directory | `~/.config/maestro/approvals/` (`MAESTRO_APPROVALS_DIR` overrides). Outside the repo. Files: `<project>/<epic>/<task stem>/<stop>.json`. |
| Container mount | Read-only at `/home/worker/.config/maestro/approvals`, always mounted by the launcher since `237` (the host creates the folder, whatever the settings); `MAESTRO_APPROVALS_DIR` points there. A worker launched before `237` with both approval settings off has no mount and must be relaunched. A worker reads records, never writes one. |
| Manager's decision | `maestro-epic.cjs approve --task <t> --stop <stop> --commit <sha> --decision approved\|rejected`, `source: "manager"`. |
| Escalation | `approval-escalate` writes `<stop>.escalation.json` and prints the question to ask the user. |
| User's answer | PostToolUse `AskUserQuestion` on `maestro-human-review-gate` (`source: "user"`). Records only in the epic's manager session (its stored name equals the recorded manager), only for a question carrying the `approval-escalation:<task>:<stop>` marker, and only for an answer starting "Approve" or "Reject". |
| Check | `maestro-epic.cjs approval-check --task <t> --stop <stop> [--commit <sha>]`. |

**Matching (`checkApproval`).** A record approves only the exact task (basename), stop and commit. The
commit matches when both are at least 7 hex characters and one is a prefix of the other. Other task,
other stop, other commit, a `rejected` decision and a malformed file are all refused, with the reason named.

**Escalation list (`classifyEscalation`).** The manager cannot approve these; it runs `approval-escalate`
and the user answers in the manager session:

| Reason | Triggers when |
| --- | --- |
| `suite-not-green` | `--suite` is not `green`, nor `affected-green` at a commit or human-review stop (`298`); a merge takes only `green` |
| `scope-change` / `decision-conflict` / `security-finding` | named by the manager with `--escalation` |
| `outward-git` | a git or `gh`/`glab` command passed with `--op`: a push (force included), branch delete, history rewrite |
| `config-change` | a path passed with `--paths` under agents, skills, rules, workflows, handoffs, reports, hooks, templates, `maestro.json`, settings, `CLAUDE.md`/`AGENTS.md` |
| `second-redirect` | the ticket's redirect count reaches two |

The manager supplies these facts as flags; the CLI does not inspect the diff.

A rejection is always recordable. A pending escalation blocks a manager approval for that stop, and a
user record at the same commit cannot be replaced by the manager.

**Gate.** With the setting on and a containerized worker, `checkHumanReview` denies `AskUserQuestion` at
a human review whose review file exists, and the denial says whether a matching record exists
(`approvalGuidance`). The gate covers the human-review stop only; the commit and merge stops are checked by the
orchestrator's `approval-check`. Pane text and `[manager message]` lines are never approval.

## User-answered approvals (`194`)

Opt-in: `"approvals_in_manager": true` in `maestro.json` (default off). Recorded per worker at launch
(`EpicWorker.approvals_in_manager`, set on first record and never changed after), so a later change
affects only later workers. Read by `resolveApprovalsInManager`. Host and containerized workers both
use it.

**Route (`approvalRoute`, `manager-approval.ts`).** Per stop, one of three, checked in this order:

| Route | When | Worker does |
| --- | --- | --- |
| `manager-judges` | containerized worker with `manager_approval` on (`177`) | the manager's own approval record, unchanged |
| `ask-manager` | `approvals_in_manager` on, a manager is named, not marked unreachable, and not known to be dead | writes an approval request to the epic inbox (a host worker also sends the manager one line), then waits |
| `ask-here` | otherwise | asks the user in its own session (as before) |

A manager approval record (`manager_approval`) is a different thing and keeps its own rules: the manager
never answers for the user under `ask-manager`.

**Liveness.** A host worker's manager is live when `isManagerSessionLive` finds a fresh heartbeat, or a
log written within 15 minutes, via the `gate-project.ts` roots. Not live, or no session name recorded,
means `ask-here` at the next check (`approval-request` prints the fallback; `approval-check` says not
applicable). A containerized worker cannot see its manager's liveness: it waits at the stop until
`approval-request --unreachable` is run in its own pane (no timeout).

**Escalation.** The manager runs `approval-escalate --reason user-approval`, which writes the pending
escalation (the worker's `approval-request` does not; the mounts and deny rules keep it out of the
worker). It asks the user with a question carrying the `approval-escalation:<task>:<stop>` marker. A
marked question that arrives with answers already filled in is refused, so the manager cannot answer
for the user.

**Recording (`recordUserAnswer`).** PostToolUse `AskUserQuestion` on `maestro-human-review-gate` writes a
`source: "user"` record only from the epic's manager session, only for the marker, only for an answer
starting "Approve" or "Reject". Each record is an Ed25519 signature over `["maestro-approval-v1", project,
epic, basename(task), stop, commit, decision, note, ts]`. The private key is
`~/.config/maestro/keys/approval-signing.key`; the public key `approval-key.pub` sits beside the records
in `~/.config/maestro/approvals/`.

**Gate.** The worker's gate accepts only a recorded user answer matching its exact task, stop and commit
(`findApproval`, `userOnly`). A signature that fails to verify is `unsigned` and is refused. A rejection
stops the worker and prints the user's reason. Commits match by prefix as in `checkApproval`, so an
approval at HEAD also settles a later review round at the same HEAD; a rejected stop reopens at the same
commit only through reason `user-approval`.

**Host protection is permission-level, not isolation.** The approval guard (`maestro-approval-guard.js`,
`PreToolUse`, `core/approval-guard.ts`) and the deny rules `install.ts` adds (`APPROVAL_DENY_RULES`:
`Read` and `Edit` on the keys, `Edit` on the approvals) stop a worker session writing records or reading
the key. It misses relative paths in Bash, command aliases, a `MAESTRO_APPROVALS_DIR` override, obfuscated
commands, and a session renamed to the manager's name. Docker workers are isolated by their read-only mount. A host worker is not isolated from the main checkout at all: see the probe record in `guard-design`.
`200`: if `lib/maestro-epic.cjs` cannot load, the guard asks about a `git commit` or `git merge` through a shell
tool instead of allowing it (fail closed); other calls are unaffected. `241`: a refused `approve` or `approval-escalate` (command hit) names a renamed manager's both names and says to ask the user before `set-manager`; a recorded worker or unnamed session gets no such hint, and the refusal stands.

## Epic boundaries: `boundary` (`158`)

`boundary <slug> start|end [--force]` decides whether the epic's start or end skills are due, claims
the run and writes its scope. Module: `apps/maestro/src/core/epic-boundary.ts` (`runEpicBoundary`,
`formatBoundary`), shipped in the generated lib `maestro-epic.cjs`. The git calls live there, not in
`epics.ts`, which keeps its fs/path-only rule; `epics.ts` exports `updateState` for it. Every git call
is read-only with a 10 s timeout, and a failure means "no git answer", never an error.

**Output:** one line. `nothing to run` (no list for this phase), `not due: <reason>`,
`already ran at <time>`, or `run <skills>` with the absolute scope file and its path count. The run is
claimed when the line is printed.

**State:** `state.json` gains `boundaries: { base?, start?: { at }, end?: { at } }`, where `base` is the
commit recorded at the start moment. Each run gets `.claude/epics/<slug>/boundary/<phase>-<n>/`, one
past the highest number on disk, so a rerun never overwrites an earlier folder.

| Phase | Due when | Scope |
| --- | --- | --- |
| `start` | At least one task, no recorded worker, no live claim, no task done | `## Touched surfaces` of the epic's tasks, existing files only |
| `end` | At least one task, every task done **and merged**, no unacknowledged report or note | Files changed from `base` to HEAD, existing files only; with no base, each merged task's landing commit (bookkeeping excluded) (`210`) |

- **Once only.** A phase with a claim returns `already ran`. `--force` re-runs it in a new folder. On a
  phase never claimed it changes nothing, and the due checks still apply. A forced start keeps `base`.
- **Base commit.** Recorded once at the start moment, even when the start list is empty and only the end
  list is configured, so the end scope works. Not recorded when the start moment has passed. `210`: also recorded on an epic task's first claim (`recordEpicBase`), so an end list configured later has one; a recorded base never moves.
- **End fallback.** No base (`210`): each merged task's landing commit (`landing.sha`) gives its changed files, bookkeeping paths (`.claude/epics`, `.claude/managed-tasks`, `.claude/maestro-tasks`) excluded; a task with no landing commit, or one that can't be diffed, contributes its Touched surfaces. An unreachable base or a non-git project uses the Touched surfaces rule.
- **Touched surfaces.** Only a bare or backticked path counts. Annotations (any whitespace), globs,
  `~`, absolute paths and `..` add nothing.
- **Scope paths.** Relative to the git root, or to the project when it is not in a repository. The end
  diff uses `diff.relative=false` with the `.` pathspec, so a project nested in its repository gets only
  its own files, and a user's `diff.relative` setting cannot change the paths.
- **Claim.** The decision, git calls, scope write and record run in one `updateState` callback. A throw
  records nothing and the retry runs. Concurrent callers: exactly one runs.
- **Stale claims.** A claim without a live session does not count as running, so it does not block the start.

Tests: `apps/maestro/test/core/epic-boundary-cli.test.ts` runs the installed CLI against temp projects
with real git: arguments; nothing configured; start due once, on resume, with no tasks, with workers,
with a live or stale claim, and with a done task; end due only after done, merged and acknowledged, and
not held by a review request; `--force` on an unclaimed and a claimed start; the scope rules including
nested and symlinked projects, a linked worktree and a non-git project; the empty-start base; concurrent
claims; one line per outcome; and that the command, manager skill and core module name no skill.

## Review ids and the end check (`173`)

- **Review ids are allocated like report ids.** `writeReviewRequest` takes the next `mNNN` from the log
  **and** the inbox files, then claims it by creating `inbox/mNNN-<task>.md` exclusively. A log that lost
  an entry (an older `state.json` put back by git) never reissues an id. The inbox file is a pointer
  only; the brief stays next to the task file.
- **The end check counts orphaned inbox files.** `unacknowledgedHandles` lists unacknowledged reports and
  notes by handle (`r009-167`, the form `ack` takes), including inbox files the log no longer lists. Two
  entries that share an id are both named. Review requests still do not hold the epic back.

## Docker worker safety (`191`)

- **Branch refs.** The launcher writes a `reference-transaction` hook into the host's hooks directory and
  mounts it read-only. In a container it rejects any ref update under `refs/` except the worker's own
  `task-NNN` (`MAESTRO_WORKER_BRANCH`) and the rebase, stash, bisect and worktree refs. The default branch's
  loose ref file and `packed-refs` are mounted read-only, so the default branch is refused even without the hook.
  - Leftover pseudo-refs (`199`). Git deletes `CHERRY_PICK_HEAD`, `REVERT_HEAD`, `REBASE_HEAD` and `AUTO_MERGE` through a ref transaction that locks the read-only `packed-refs`, so the delete fails with `Unable to create '.git/packed-refs.lock': Read-only file system` and the files stay. In a Docker worker the hook's `aborted` state removes them itself (a plain file delete). The launcher prints `REF_GUARD_LOCK_NOTE` once per launch. A worker launched before `199` keeps the old hook until it is relaunched.
- **Stale shared files.** `status.json`, an epic's `state.json` and every task body are checked by stamp
  (`200`; see [Task files](task-files.md), "Stamping"). A container refuses a stale one with
  `out of date in this container` and writes nothing, so a manager direction added by hand is refused until
  the host runs `sync`. The launcher stamps the current files before each container starts. `approval-request` (`383`)
  is the exception among the commands a worker runs in the manager loop: it reads `state.json` loosely, so a stale view
  never refuses it (see SKILL.md's "Loose reads").
- **Done reports.** The commit range excludes what the launch base, the default branch, each rebase target
  and (`200`) each `merge <default>` tip in the branch's reflog already hold (see the landing-guards row in
  `task-queue/SKILL.md`), so only the task's own commits count. A merge of another branch is not excluded.
- **Limits, stated plainly:**
  - A process that unsets `MAESTRO_WORKER_RUNTIME`, runs `git -c core.hooksPath=...`, or writes a loose ref
    file under the writable `.git/refs/heads/` is not stopped by the hook.
  - `refs/remotes/*` stays blocked by the user's decision, so `git fetch` and `git tag` fail in a container.
  - A worker launched before `191` has no stamps, no hook and no `MAESTRO_WORKER_BRANCH`. Relaunch it, or
    `--resume` it.
  - The live Docker checks (default and other branch refs refused from a container, the rebase miscount,
    which shared files go stale, each refusal) are the user's to run. They are not verified here.

## Worker launch environment (`201`, changed by `204`)

- **No `CODE_GRAPH_AUTO_UPDATE` on any worker.** `201` set it to `0` on both launch sites as a stopgap
  (`launchCommandFor`'s prefix, `workerRunArgs`'s `-e`); `204` removed both and the constant. Workers
  need code-graph 0.3.58 or later: from 0.3.56 its hook-started auto-update skips a linked worktree
  (a host worker now starts inside its task worktree), and 0.3.58 also skips it cleanly when `claude`
  is not logged in (a container's nested `claude -p`).

## Host workers start in their task worktree (`204`)

- **Why.** claude-tools 0.9.0's "Task worktree commits" sandbox grant is loaded from the settings of the
  folder a session STARTS in. A worker started in main failed `git add` on `.git/worktrees/<name>/index.lock`;
  one started in the worktree committed fine (task 201's trial).
- **`ready` (host runtime).** Each spawnable task has `prepare` (`prepareCommandFor`:
  `node .claude/scripts/maestro-task-status.cjs worker-worktree '<task.md>'`) and `launchFrom` (the
  sibling `<repo>-task-NNN`, `worktreePathFor`); `formatReady` prints them as `1. prepare` / `2. launch
  from`. A Docker task has no `prepare` and `launchFrom` is the main checkout (the launch is unchanged).
- **`.worktreeinclude` (`265`)**: `worker-worktree`, `worktree` and `freeform-check` copy the git-ignored paths the project lists there into the new worktree; the rules and the Docker caveat are in [Worktree include](sub-concepts/task-claims.md#worktree-include-265).
- **Broken registrations (`281`).** `sync`, `worktree`, `worker-worktree` and the epic `ready` view report every task folder whose `.git` file names a `.git/worktrees/<name>` that no longer exists (`brokenRegistrations`, `formatBrokenRegistration` in `worktree.ts`). The report prints the recovery commands (a patch saved from a temporary index, `worktree add` in a new folder, `apply --index`, the folder swap, `worktree repair`) and changes nothing. `git worktree repair` alone cannot recreate a deleted admin directory. A test that executes the printed commands must pass `recoverDir` under its own temp dir (`301`): the default `/tmp` path is not writable in a sandboxed session.
- **`worker-worktree`** (in `maestro-task-status.cjs`, `provisionWorktree` with `prepare`) creates the
  worktree and branch exactly as `worktree` does but binds no session. It refuses, creating nothing, when
  the task file is not committed on the branch's start point. An already-registered worktree is
  confirmed, not recreated. A sandbox-blocked `git worktree add` prints the `!` command and says to run
  `worker-worktree` again afterwards (that run finds the worktree and writes the grant); the manager
  launches only after that. A failed add also deletes the branch it had just created (unless a worktree
  holds it), so the printed `!` command can still run.
- **Host-worker prepare (`310`).** The manager runs the printed `worker-worktree` command alone, sandbox-excluded, so it needs no user `git worktree add`; it refuses links out of the worktree and runs no install. Detail and limits: `task-claims.md`, "Prepare under the sandbox"; the exclusion's caveats: `maestro-install`'s `sandbox.md`.
- **Ignored task file (`244`).** In an ignored-mode install `.claude/` is git-excluded, so the task file
  can never be committed and a new worktree has no `.claude/scripts` or skills either. When the file is
  not on the start point but `isIgnoredFile` (exists and `git check-ignore`), `worker-worktree` goes on,
  and `provisionIgnoredTask` (`worktree-footprint.ts`, run from `finishPrepare`, so also on a re-run)
  copies the task file and the ignored `.claude` runtime (`SESSION_RUNTIME_ENTRIES`; never the queue,
  epics, channels or session state) without overwriting anything. A copy git would not ignore in the
  worktree is removed; for the task file that prints `NOT ready`. `ready` says the file will be copied
  (`copiesIgnoredTask`, only when the CLI passes `readyTasks` a git runner). Edits made to the copies in
  the worktree are lost with it. `node_modules`, `.venv` and secret dot-env files are never copied; a
  link into the main checkout is re-pointed into the worktree (`222`, `task-claims.md`); a dangling one
  is reported on every run; a failed `git ls-files` prints
  `NOT ready`.
- **The grant is WRITTEN, not just printed** (decision recorded for the review brief). It goes into the
  new worktree's own `.claude/settings.local.json` (gitignored), merged into any lists already there, as
  `sandbox.filesystem.allowWrite` = the worktree's git directory, `<common>/objects`,
  `<common>/refs/heads/<branch>` and its `.lock`, `<common>/logs/refs/heads/<branch>` (not `packed-refs`:
  it holds every branch's refs, so granting it would widen past this branch);
  `denyWrite` = the git directory's `config.worktree`, `gitdir`, `commondir`. The file is first SEEDED
  from the main checkout's `.claude/settings.local.json` (absent keys copied, objects merged, list
  entries added, nothing overwritten), so the worktree's copy keeps the channel Edit rule (`197`). So the worker inherits main's local permission rules, and a re-run re-adds any seeded entry the user removed from the worktree's file.
  **Not a boundary (probe, 2026-12-11, Linux).** Claude Code also merges main's `settings.local.json` into the session and grants the whole shared `.git` with no settings entry, so this file does not confine the worker. The seed is still kept for the channel rule, not for isolation. Details: `guard-design`'s probe record.
  Why written: the names are exact per worktree (hand-typing them is what the 201 trial had to do), and the file is the worktree's own, so it does not change main's file and is never committed. The names are also printed, so `/setup-claude-guardrails` can
  take them instead. The main checkout's settings are only read (to seed), never written.
- **Adoption, no second worktree.** The worker's `worktree` command finds the worktree already its own:
  `bindStartedInWorktree` (run before every command except `worker-worktree`) writes the `worktree.json` pointer in the main
  checkout's session directory when the session's state lives in a linked worktree on a `task-NNN`
  branch, so `worktree` answers "already works in it". When the worktree has no `maestro.json` of its
  own, `worker-worktree` and `worktree` copy `maestro.json` in (`copyProjectConfig`; adoption goes
  through the `188` path). `maestroProjectDirs` is unchanged: a worktree without a config is not a
  project to the hooks, which is why the copy matters.
- **Where state lands from a worktree session.** Claims, `status.json`, epic records and channels stay in
  the main checkout (`mainCheckoutRoot`, `hookProjectDir`); session state follows the pointer into the
  worktree. `worker-worktree-204.test.ts` runs it against real repos. In an ignored-mode install the
  worktree also gets the ignored task file and `.claude` runtime, copied in (`244`, above);
  `worker-worktree-244.test.ts` covers that copy.

## Post-mortem items (`252`)

- **Store.** `<project>/.claude/epics/<slug>/post-mortem.json`: `{items: [...]}`, written only by `epics.ts` under the epic lock by rename, never hand-edited. It is kept out of `state.json` so a containerized worker's stale view of that file cannot block a post-mortem.
- **Item.** `id` (`pNNN`), `source` (`worker` with `task` and `session`, or `manager`), `at`, `description`, `evidence`, optional `topic`, `priority` (`high|normal|low`), `status` (`unreviewed`, or the decision `fix|explore|task|drop`), `decided_at`, `decision_note`.
- **Commands.** `post-mortem-add` (a worker passes `--task`, a task in no epic is refused; the manager passes the slug), `post-mortem-review <slug>` (only unreviewed items: one short line each, id, priority, topic and the first 100 characters of the description, no evidence; a repeated group gets one header with its count and sources), `post-mortem-show <slug> <id>...` (the full items, evidence included, from `post-mortem.json` or the archive; an id in neither file is refused), `post-mortem-decide <slug> <decision> <id>...` (all or nothing; a decided id is never listed again, and an archived one is refused as already decided and archived).
- **Refusals.** A stale view in a container refuses through `assertFreshShared` (task 191's rule); an unreadable file is never read as empty, so the next write cannot erase it.
- **Archive (`371`).** Decided items move to `<project>/.claude/epics/<slug>/post-mortem-archive.json` (same `{items: [...]}` shape) at the epic end boundary, by `archivePostMortem` under the epic lock; unreviewed items stay in `post-mortem.json`. Ids (`pNNN`) count across both files, so a new item never reuses an archived id.
- **Archive at the end boundary (`371`).** `boundary <slug> end` archives the decided items after its claim. It also runs on an `already ran` re-run (a newly decided item is archived then) and on a finished epic with no end skill list. The boundary line is unchanged; the archive outcome is its own second line, `N decided post-mortem item(s) moved to post-mortem-archive.json`, printed only when something moved. A failure prints `post-mortem archive NOT done: <error>` and is retried by the next `boundary <slug> end`; it never rolls back the claim.

## Tests

`apps/maestro/test/core/epics-cli.test.ts` spawns the installed commands against temp projects:
create/link/unlink/show, linking a nonexistent task (exit 1, nothing written), sequential writers
keeping every entry and `epic`, claim with and without a name, report write/ack/list including no
manager, no-epic report, and `maestro-write-tasks.cjs --epic`. `085`'s `cross-epic notes` block:
`list` text and `--json`; a note written and logged before return; refused routes and empty bodies
writing nothing; held-open stdin exiting promptly on a refused route; a note to a manager-less epic
acked once after resume; cross-epic `blockedBy` edges in both directions; separate, never-reused
`n`/`r` counters; the sender unable to ack; concurrent note and report writers keeping every entry.
`125`'s `ready` block: the three buckets, dead claims, stale `ready`, cross-epic blockers, the cap
and its clamp, unnumbered worker names, the main checkout from a worktree, bad `--cap`/unknown epic.
`128` adds: apostrophe filenames (numbered and unnumbered), whose printed command is run through a
real `sh -c` with a stub `claude` first on `PATH` recording argv (`shellArgv`); and claim liveness
judged by the session log's mtime (`fs.utimesSync`), not `claimed_at` — an old claim with a fresh log
stays `running`, a log idle past the cap comes back `ready` (reaped on read) or `pending` with a
recorded worker.
