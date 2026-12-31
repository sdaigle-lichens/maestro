# Epics (`084`, `085`)

An epic groups related tasks that several `/maestro` sessions run at once, coordinated by one resumable
`maestro-manager` session. Docker specifics are in [Docker workers](docker-workers.md).

**Epic files:** `EPIC.md` (goal, scope, open decisions, cross-task standing rules, unmerged merge-plan rows),
`EPIC-decisions.md` (settled decisions and merged rows, moved there by the manager once every task they name has
merged), `state.json`, `inbox/`, `post-mortem.json`.

**Code:** `epics.ts`, shipped as the generated `lib/maestro-epic.cjs` (entry `plugin-entries/maestro-epic.ts`)
behind `maestro-epic.cjs`, whose usage text lists every command. Callers never see the lock, the file layout or
the id scheme.

## Design decisions

- **The tracker is the only source of membership**: the `epic` field of the task's `status.json` entry. The epic
  keeps no task list. Every rebuild path (`buildStatusMap` in `tasks.ts` and its CJS twin, `sync`, `markDone`)
  preserves `epic`. `setTaskEpic` rereads and writes only the named entries, all or nothing. A worker can erase
  that field, so the merge-trust lookups (`epicSlugForTask`, `mergeRuntimeOf`) fall back to every epic's recorded workers.
- **Session names, never addresses.** An address belongs to one process; the manager rediscovers live sessions by
  name with `ListAgents` each time it opens or resumes. `245`: `state.manager` also records the creating session's
  `session_id` (a rename keeps it). `266`: `epicOfManagerSession` matches that id, never the name, so a renamed
  manager is still found.
- **The CLI fills in the caller's own name (`113`).** The `maestro-session-name` hook names a session from its id
  (`maestro-<id8>`, `maestro-mgr-<id8>`, or a custom title kept as is) and re-applies it on restart.
  `create --manager`, `set-manager`, `report --from`, `note --from` and `ack --by` prefer the caller's stored name;
  the passed one is a fallback. `add-worker`, run by the manager FOR a worker, uses the caller's stored name only
  when the caller is a worker and not this epic's manager, else the `--task` claim's name, else the typed name.
  `201`: a generated name never replaces a typed one. `show` prints `name mismatch` when a recorded worker's name
  differs from its live claim's, because reports arrive under the claim's name.
- **A failed send is not a gone manager (`102`).** `report` and `note` print a hint: on a failed `SendMessage` run
  `ListAgents`; if exactly one session plausibly matches, ask the user before messaging it. The saved file is the delivery.
- **Durable inbox plus acknowledgement.** `ack` is the only delivery proof. A report written with no manager
  survives and is listed on resume.
  - `171`: a new id is one past the highest in the log AND in the inbox file names, because a git reset of the
    committed `state.json` can drop a log entry while its file stays. Files are written exclusively, under the epic
    lock. `173`: review ids work the same way; the `mNNN` file is a pointer only, the brief stays next to the task file.
  - `171`: an ack covers exactly one entry. An id shared by two entries is refused, listing each handle
    (`r009-167`); ack by handle or file name.
  - `171`: an inbox file no log entry names is listed as an orphan, and `ack` re-logs it first.
- **Write discipline.** All `state.json` writes go through `updateState`: mkdir lock (`dir-lock.ts`, shared with a session's
  `session.json`; 5 s wait; only a dead holder's lock is broken, an ownerless one after 15 s; released only by its owner token),
  reread fresh, atomic rename (`451`). The tracker write is read-then-rename **without** a lock:
  safe for sequential writers, not overlapping ones (four simultaneous `link` processes lost updates).
  `387`: the lock, scope folders, `EPIC.md`, new inbox files and the `.verdicts/`/`.answers/` records are written
  no-follow, because a worker can write there; a linked or hard-linked record is refused by name, a malformed one skipped.
- **The epic folder lives in the main checkout** (`mainCheckoutRoot`), so worktree runs and the manager see the same epic.
- **A manager's message is never the user's approval.**
- **No epic, no cost.** `report` checks for an epic before reading stdin and exits 0 saying the task belongs to none.
- **`of <NNN-task.md>`** prints the task's epic slug, or nothing when it is in none. `303`: a missing or unparseable
  tracker, or a task it does not list, exits 1 naming it (only `of` is this strict).
- `epics.ts` stays `fs`/`path` only; `epics.ts` is generated into a lib rather than hand-twinned, to avoid a third parity pair.

## Reports

- **The report is a step (`100`).** `done` prints the exact report command (`reportCommandFor`), with the claim's
  session name baked into `--from` because `done` deletes the claim. The orchestrator's Step 6 runs it. `201`: in a
  container the printed step says to wait and send no SendMessage.
- **The report guard (`170`, `checkReportCommit` in `landing-guards.ts`).** A report that declares the task done
  (tracker `done`, or an `Outcome:`/`Status:` done line) is refused, exit 1, nothing written, unless it names an
  existing commit:
  - while `task-NNN` has commits the default branch lacks: a commit on that branch, not already on the default branch;
  - otherwise: a default-branch commit whose message names `task-NNN` or the task file.

  `191`/`200`: only the task's own commits count. The range excludes what the launch base, the local and `origin`
  default branch, each rebase target and each `merge <default>` tip in the branch's reflog already hold. A merge of
  another branch is not excluded.
- **Unset `origin/HEAD` (`182`).** Every done report is refused, naming `git remote set-head origin --auto` or
  `git remote set-head origin <branch>`. Maestro never falls back to `main` or `master`. A dangling `origin/HEAD`
  gets no hint; known, not handled.
- **Sender fallback.** Without `--from`, `report` uses the claim's `session_name`, else leaves the sender unset. A bare
  flag counts as not passed (`201`). `approval-request` with neither name refuses, naming `--from`.
- `342`: an empty or whitespace-only report is refused.
- `338`: `reports` prints an inbox file of at most 30 lines and 1500 characters inline; a longer one gets a
  read-the-file line naming the cap it hit.
- **Launch failures (`355`).** A launch the host launcher refuses before the container starts writes one
  `launch-failed` entry (`fNNN`): reason, printed message, recovery steps. It is never a report, never counts as done
  and never feeds the landing. One unacknowledged entry per task and reason. `ack` clears it.
- **Worker runtime (`374`).** `show` prints `worker runtime: docker|host|not recorded` per task and `reports` adds a
  Docker line under a Docker worker's entries, both from the runtime recorded at launch, never the live `worker_runtime`.
- **Folded text (`403`).** `show` and `ready` fold settled tasks into one count line naming `--all`; done tasks with no
  landing record get their own line, and `pr-opened` and `refused` results always print. `--json` never folds.

## Inbox entries that `ack` refuses

- **Questions (`250`).** A covered worker's non-approval question goes to its manager:
  `question --task <t> --file <f>` writes `qNNN`; `answer --task <t> --file <f> [--id <qNNN>]` logs the answer, writes
  `.answers/<id>-<task>.json` and adds the text to the task file's `## Manager answers`; `answer-check --task <t>`
  prints it (exit 3 while waiting, 4 when no question exists). An answer is never an approval. Design-option and
  confidence questions go the same way, from the worker's written proposal. `338`: the question gate files a refused
  question itself (`- Question key:` header, no notes file), so the worker only waits.
- **Review requests (`132`).** `mNNN` is listed until a `verdict` log entry names it or a newer request for the same
  task supersedes it. The redirect cap is 1. `338`: on the host, `review-verdict` with a redirect or escalate and no
  `--note <file>` is refused and nothing is recorded. The worker's side is in `maestro-architecture`, **Manager review**.

## Cross-epic notes (`085`)

One manager per epic. A manager notifies another through that epic's inbox, never through a message alone.

- `list [--json]` prints `<slug>  manager: <name|(none recorded)>  unacknowledged: N`.
- `note <to-slug> --from-epic <slug> [--from "<name>"] [--subject "..."] [--needs-reply] --file <path>|-` writes
  `nNNN` in the RECEIVING epic, then prints the manager name to message, or that the note waits for a resumed one.
  `--needs-reply` (`245`) marks it in `watch` and `show`.
- `245`: `open-manager` prints how to reopen a closed manager (`openManagerPlan`): `claude --resume <id> --autocompact 140k` when an id is
  recorded, else a fresh `/maestro-manager <slug>` with `--autocompact 140k` (`446`), from the main checkout; it throws when that manager is live.
  `open-policy` answers `never`, `open` or `ask` from `open_closed_managers`.
- `show` lists **cross-epic dependencies**: `blockedBy` edges with exactly one end in this epic, blocker not done.
- **Route check before the body.** An unknown receiver or sender, or a note to the sender's own epic, is refused before
  stdin is read (as `report` does): a refused call must not block on held-open stdin.
- Each id letter has its own counter. A note's id belongs to the receiving epic only; the sender cannot ack it.
- A note is a teammate's request, never the user's approval. A manager never edits another epic's tasks; it asks
  that epic's manager.

**What affects another epic** (user-approved policy)

| Kind | Examples | Who detects it |
| --- | --- | --- |
| Shared Maestro setup change | agents, skills, workflows, rules, handoff templates, `maestro.json`; applying team-meeting changes | The manager making the change: `list` + `show` before applying |
| Task change crossing epics | add/remove a `blockedBy` edge to or from another epic's task; re-block a task another epic depends on; link/unlink a task another epic owns | The manager; `show` names the affected epics |
| Finding about a file or module another epic's tasks touch | a shared module turns out fragile | Manager judgment or user flag; no auto-detection |

## Spawning workers: `ready` (`125`)

Before the first spawn the manager makes sure `EPIC.md` holds a merge-plan table (`145`): one row per unmerged task,
with merge order, base branch, the version-file owner and the shared touched surfaces. Spawning follows that order.

`ready <slug> [--cap <n>] [--json]` is the spawn list (`readyTasks`, `formatReady`). The `maestro-manager` skill opens
one herdr tab per `[spawn]` task (`herdr tab create`, `herdr pane run <launch command>`, then `add-worker --task`).
Without herdr, outside a herdr pane (`HERDR_ENV` not `1`), or when `herdr status server` does not print
`status: running`, it prints the commands instead. With `auto_spawn_workers` on (`251`) the manager starts `[spawn]`
tasks without asking, on open or resume and when a slot frees; off, it asks first. Under the Bash sandbox herdr needs
the opt-in `maestro-sandbox-allow.cjs --herdr` entries (`127`), never a default, since `herdr pane run` escapes the
sandbox; see `installing-maestro`.

Each unfinished epic task lands in exactly one bucket:

| Bucket | Rule |
| --- | --- |
| `running` | A **live** claim. Wins over a recorded worker. |
| `pending` | A worker recorded with `add-worker --task` and no live claim: not started, or its claim aged out. |
| `waitingOnMerge` (`146`) | Blockers all done but at least one `unmerged`. Never spawnable: `merge` the blocker, or `mark-merged` after a hand merge. A `pr-opened` blocker (`192`) prints `PR <url> open`: wait until the user has pulled, then `mark-merged` (`--merged-as <sha>` for a squash or rebase merge). |
| `ready` | Tracker `ready` **and** every known `blockedBy` entry `done`, in any epic: a hand-edited stale `ready` never spawns a blocked task. |

`slots = max(0, cap − running − pending)`: the first `slots` ready tasks are `[spawn]`, the rest `[waits for a slot]`.
The cap is `max_parallel_workers` (`251`, default 5); `--cap` wins and must be an integer ≥ 1.

- **`pending` is the double-spawn guard**: without it an unclaimed worker's task looks ready and is spawned twice. A
  worker that never starts holds its slot until `remove-worker`.
- **Names and commands are derived, not stored**: `<slug>-<NNN>` (or `<slug>-<basename>`), and
  `claude -n '<name>' [--model '<worker_model>'] '/maestro .claude/maestro-tasks/<task.md>'`, POSIX single-quoted. With
  `worker_runtime: "docker"` the command is the [launcher's](docker-workers.md#launch-175) instead; the herdr steps do not change.
- **`cwd` is the main checkout**, even from a worktree. It is not where host workers launch; each task prints its own `launch from`.
- `319`: `prepareWhy` prints why a prepare line fell back to the project copy instead of the protected installed one.
- `281`: it also prints this epic's broken worktrees with their recovery commands.
- `238`: the recorded pane is `--pane`, else `HERDR_PANE_ID`, on a first launch and a resume alike.
- Workers need code-graph 0.3.58 or later: its hook-started auto-update then skips a linked worktree, and a session
  where `claude` is not logged in.

## Host workers start in their task worktree (`204`)

- **Why.** The sandbox's "Task worktree commits" grant is loaded from the settings of the folder a session STARTS in. A
  worker started in main failed `git add` on `.git/worktrees/<name>/index.lock`.
- **`ready`** prints, per host task, `1. prepare` (`worker-worktree '<task.md>'`) and `2. launch from` (the sibling
  `<repo>-task-NNN`). `222`: in ignored mode that worktree is the only launch path, never the main checkout.
- **`worker-worktree`** creates the worktree and branch as `worktree` does but binds no session. It refuses, creating
  nothing, when the task file is not committed on the branch's start point. A registered worktree is confirmed, not
  recreated. A sandbox-blocked `git worktree add` prints the `!` command; run `worker-worktree` again afterwards (that
  run writes the grant), and launch only then. A failed add deletes the branch it had just created, so the printed
  command can still run. `310`: the manager runs it alone, sandbox-excluded; see
  [Claims](task-claims.md), "Prepare under the sandbox".
- **What it copies in:** [`.worktreeinclude` paths](task-claims.md#worktree-include-265) and, in ignored mode, the
  [task file and `.claude` runtime](task-claims.md#ignored-task-file-and-runtime-244).
- **The grant is written, not just printed**, into the worktree's own git-ignored `.claude/settings.local.json`, merged
  into any lists there. `sandbox.filesystem.allowWrite` = the worktree's git directory, `<common>/objects`,
  `<common>/refs/heads/<branch>` and its `.lock`, `<common>/logs/refs/heads/<branch>`; not `packed-refs`, which holds
  every branch's refs. `denyWrite` = the git directory's `config.worktree`, `gitdir`, `commondir`. The file is first
  seeded from the main checkout's `settings.local.json` (absent keys copied, objects merged, list entries added,
  nothing overwritten), so it keeps the channel Edit rule (`197`); a re-run re-adds a seeded entry the user removed.
- **The grant is not a boundary** (probe, Linux). Claude Code also merges main's `settings.local.json` into the session
  and grants the whole shared `.git`, so the file does not confine the worker. See `guard-design`'s probe record.
- **Adoption, no second worktree.** `bindStartedInWorktree` (before every command except `worker-worktree`) writes the
  `worktree.json` pointer when the session's state lives in a linked worktree on a `task-NNN` branch, so `worktree`
  answers "already works in it". A worktree without its own `maestro.json` gets a copy (`copyProjectConfig`): without
  one it is not a project to the hooks.
- **Where state lands.** Claims, `status.json`, epic records and channels stay in the main checkout; session state
  follows the pointer into the worktree.
- **Broken registrations (`281`).** `sync`, `worktree`, `worker-worktree` and `ready` report every task folder whose
  `.git` file names a missing `.git/worktrees/<name>`, print the recovery commands and change nothing.
  `git worktree repair` alone cannot recreate a deleted admin directory. A test that executes the printed commands must
  pass `recoverDir` under its own temp dir (`301`): the default `/tmp` path is not writable in a sandboxed session.

## Finishing workers (`180`)

Order after a merge is recorded: `close-worker`, then `finish-worker` (which drops the pane id).

- **`close-worker <slug> <name>`** (`280`, `closeWorkerPane` in `worker-delivery.ts`) closes a merged Docker worker's
  recorded herdr pane and changes no record. It refuses, naming the reason and the fallback, for: a host worker; an
  unreadable or host launch record (in a sandboxed session the message names `/maestro-update`, which adds the launches
  folder to the allowed reads, `327`); a task not recorded as merged; no pane; an id not shaped `w<id>:p<id>` (letters
  and digits; only this gate requires it, `isValidPaneId` is looser); a session outside herdr; the manager's own pane; a
  pane another unfinished worker holds; and a close herdr refuses. When herdr was not reached it prints one `!` command
  for the close, `finish-worker` and `prune`. A **missing** launch record still closes when the epic records the worker
  as Docker. That the post-mortem was recorded first is enforced by the skill text only.
- **`finish-worker <slug> <name>`** records a worker whose session the user confirmed stopped, or whose pane
  `close-worker` closed. It sets `finished_at` and drops `pane`, so `show` lists it as finished and `ready` frees its
  slot. `238`: while `activeWorkerOfTask` names a worker, the host's `merge` keeps the task worktree; `finish-worker`
  removes it. What it removes for a Docker worker, and `prune`: [Docker workers](docker-workers.md#finish-and-prune-180).
- **`447`:** `addWorker` under an existing name (`add-worker`, a relaunch, resume and the Docker launcher alike) clears
  `finished_at`, so the record never says a running worker is stopped. The sandbox-exempt form reads it for a host
  worker: [Pinned finish-worker](../../workers-and-landing/sub-concepts/host-commands.md#pinned-finish-worker).

## Manager approval for containerized workers (`177`)

Opt-in: `"manager_approval": true`. Applies only to a containerized worker; a host worker always asks the user.

| Piece | Where |
| --- | --- |
| Record directory | `~/.config/maestro/approvals/` (`MAESTRO_APPROVALS_DIR` overrides), outside the repo: `<project>/<epic>/<task stem>/<stop>.json`. |
| Container mount | Read-only at `/home/worker/.config/maestro/approvals`, always mounted (`237`). A worker reads records, never writes one. |
| Manager's decision | `maestro-epic.cjs approve --task <t> --stop <stop> --commit <sha> --decision approved\|rejected`, `source: "manager"`. |
| Escalation | `approval-escalate` writes `<stop>.escalation.json` and prints the question to ask the user. |
| User's answer | See [Recording](#user-answered-approvals-194). |
| Check | `maestro-epic.cjs approval-check --task <t> --stop <stop> [--commit <sha>]`. |

**Matching (`checkApproval`).** A record approves only the exact task (basename), stop and commit. Commits match when both
have at least 7 hex characters and one is a prefix of the other. Anything else, a `rejected` decision and a malformed
file are refused with the reason named.

**Escalation list (`classifyEscalation`).** The manager cannot approve these; it runs `approval-escalate` and the user
answers in the manager session:

| Reason | Triggers when |
| --- | --- |
| `suite-not-green` | `--suite` is not `green`, nor `affected-green` at a commit or human-review stop (`298`); a merge takes only `green` |
| `scope-change` / `decision-conflict` / `security-finding` | named by the manager with `--escalation` |
| `outward-git` | a command passed with `--op`: push, branch delete, history rewrite (`commit --amend`, `reset --hard` included), any `gh`/`glab` |
| `config-change` | a path passed with `--paths` under `.claude/` agents, skills, rules, workflows, handoffs or reports, a plugin's agents, skills, hooks or templates, `maestro.json`, settings, `CLAUDE.md`/`AGENTS.md` |
| `second-redirect` | the task's redirect count reaches two |

`ESCALATION_REASONS` also holds `host-run-change` (see [Landing](landing.md)) and `user-approval` (below).

The manager supplies these facts as flags; the CLI does not inspect the diff. A rejection is always recordable. A
pending escalation blocks a manager approval for that stop, and the manager cannot replace a user record at the same commit.

**Gate.** `checkHumanReview` denies `AskUserQuestion` at a human review whose review file exists, and says whether a
matching record exists. It covers the human-review stop only; the commit and merge stops are checked by the
orchestrator's `approval-check`. Pane text and `[manager message]` lines are never approval.

## User-answered approvals (`194`)

Opt-in: `"approvals_in_manager": true` (default off), for host and containerized workers. Recorded per worker at launch
and never changed after, so a later change affects only later workers.

**Route (`approvalRoute`, `manager-approval.ts`)**, per stop, checked in this order:

| Route | When | Worker does |
| --- | --- | --- |
| `manager-judges` | containerized worker with `manager_approval` on (`177`) | uses the manager's own approval record |
| `ask-manager` | `approvals_in_manager` on, a manager is named, not marked unreachable, not known to be dead | writes an approval request to the epic inbox (a host worker also sends the manager one line), then waits |
| `ask-here` | otherwise | asks the user in its own session |

Under `ask-manager` the manager never answers for the user.

**Liveness.** A host worker's manager is live when `isManagerSessionLive` finds a fresh heartbeat, or a log written within
15 minutes. Not live, or no name recorded, means `ask-here` at the next check. A containerized worker cannot see its
manager's liveness: it waits, with no timeout, until `approval-request --unreachable` is run in its own pane.

**Escalation.** The manager runs `approval-escalate --reason user-approval` (the worker's `approval-request` does not
write it) and asks the user with a question carrying the `approval-escalation:<task>:<stop>` marker. A marked question
that arrives with answers already filled in is refused, so the manager cannot answer for the user.

**Recording (`recordUserAnswer`).** PostToolUse `AskUserQuestion` on `maestro-human-review-gate` writes a
`source: "user"` record only from the epic's manager session (its stored name equals the recorded manager), only for the
marker, only for an answer starting "Approve" or "Reject". Each record is an Ed25519 signature over
`["maestro-approval-v1", project, epic, basename(task), stop, commit, decision, note, ts]`. The private key is
`~/.config/maestro/keys/approval-signing.key`; `approval-key.pub` sits beside the records.

**Gate.** Only a recorded user answer matching the exact task, stop and commit passes (`findApproval`, `userOnly`). A
signature that fails to verify is `unsigned` and refused. A rejection stops the worker and prints the user's reason.
An approval at HEAD also settles a later review round at the same HEAD; a rejected stop reopens at the same commit only
through reason `user-approval`.

**Host protection is permission-level, not isolation.** The approval guard (`maestro-approval-guard.js`,
`approval-guard.ts`) and the deny rules `install.ts` adds (`APPROVAL_DENY_RULES`) stop a worker session writing records
or reading the key. They miss relative paths in Bash, command aliases, a `MAESTRO_APPROVALS_DIR` override, obfuscated
commands, and a session renamed to the manager's name. Docker workers are isolated by their read-only mount.

- `200`: if `lib/maestro-epic.cjs` cannot load, the guard asks about a `git commit` or `git merge` instead of allowing it.
- `241`: a refused `approve` or `approval-escalate` names a renamed manager's both names and says to ask the user before
  `set-manager`; the refusal stands.
- `231`/`237`: in a container whose protections hold (`containerProtections`) the text checks are off and the path checks
  stay on. While they are on there, a refusal carries the reason, so a mis-detected container can be told from a real refusal.

## Epic boundaries: `boundary` (`158`)

`boundary <slug> start|end [--force]` (`epic-boundary.ts`) decides whether the epic's start or end skills are due, claims
the run and writes its scope. Every git call is read-only with a 10 s timeout; a failure means "no git answer", never an error.

**Output:** one line: `nothing to run`, `not due: <reason>`, `already ran at <time>`, or `run <skills>` with the absolute
scope file and its path count. The run is claimed when the line is printed.

**State:** `state.json` holds `boundaries: { base?, start?: { at }, end?: { at } }`. Each run gets
`.claude/epics/<slug>/boundary/<phase>-<n>/`, never overwriting an earlier folder.

| Phase | Due when | Scope |
| --- | --- | --- |
| `start` | At least one task, no recorded worker, no live claim, no task done | `## Touched surfaces` of the epic's tasks, existing files only |
| `end` | At least one task, every task done **and merged**, no unacknowledged report or note | Files changed from `base` to HEAD, existing files only |

- **Once only.** `--force` re-runs a claimed phase in a new folder. On a phase never claimed it changes nothing: the due
  checks still apply. A forced start keeps `base`.
- **Base commit.** Recorded once at the start moment, even with an empty start list, and (`210`) on an epic task's first
  claim (`recordEpicBase`). A recorded base never moves.
- **End fallback, no base (`210`):** each merged task's landing commit gives its changed files, bookkeeping paths
  (`.claude/epics`, `.claude/managed-tasks`, `.claude/maestro-tasks`) excluded; a task without a usable landing commit
  contributes its Touched surfaces. An unreachable base or a non-git project uses the Touched surfaces.
- **Touched surfaces.** Only a bare or backticked path counts. Annotations, globs, `~`, absolute paths and `..` add nothing.
- **Scope paths** are relative to the git root, or to the project outside a repository. The end diff uses
  `diff.relative=false` with the `.` pathspec, so a nested project gets only its own files whatever the user's config.
- **Claim.** Decision, git calls, scope write and record run in one `updateState` callback: a throw records nothing, and
  of concurrent callers exactly one runs.
- `173`: the end check counts orphaned inbox files too, by handle. Review requests do not hold the epic back.

## Post-mortem items (`252`)

- **Store.** `.claude/epics/<slug>/post-mortem.json`, `{items: [...]}`, written only by `epics.ts` under the epic lock,
  never by hand. It is apart from `state.json` so a worker's stale view of that file cannot block a post-mortem.
- **Item.** `id` (`pNNN`), `source` (`worker` with `task` and `session`, or `manager`), `at`, `description`, `evidence`,
  optional `topic`, `priority` (`high|normal|low`), `status` (`unreviewed`, or `fix|explore|task|drop`), `decided_at`,
  `decision_note`.
- **Commands.**
  - `post-mortem-add`: a worker passes `--task` (a task in no epic is refused); the manager passes the slug.
  - `post-mortem-review <slug>`: unreviewed items only, one short line each, no evidence; a repeated group gets one
    header with its count and sources.
  - `post-mortem-show <slug> <id>...`: full items, from the store or the archive; an unknown id is refused.
  - `post-mortem-decide <slug> <decision> <id>...`: all or nothing; an archived id is refused as already decided. The note of a
    `fix` names the changed file first (`460`, skill text only).
- **Choosing the fix (`460`).** The manager's review reads `maestro-post-mortem`'s `references/fix-placement.md` before it
  recommends one; a worker recording items never does.
- **Refusals.** A stale container view refuses (`assertFreshShared`). An unreadable file is never read as empty, so the
  next write cannot erase it.
- **Archive (`371`).** `boundary <slug> end` moves decided items to `post-mortem-archive.json` after its claim, also on an
  `already ran` re-run and on a finished epic with no end skill list. Ids count across both files. The outcome is a second
  output line, printed only when something moved; `post-mortem archive NOT done: <error>` is retried by the next
  `boundary <slug> end` and never rolls back the claim.
