# Containerized (Docker) workers: replies, merges, cleanup and questions

Read from the manager skill's event table (SKILL.md) for a worker whose runtime **recorded at
launch** is `docker` (`show` prints `worker runtime: docker` under its task, `reports` under each of
its entries), never because of the project's current `worker_runtime`. Read it before you reply to
such a worker or tell it anything, resume it, give it its merge turn, merge its task, close or clean up
after it, or answer its question (`qNNN`). `maestro-epic.cjs <args>` means
`node "<manager skill dir>/../../scripts/maestro-epic.cjs" <args>`. A section named in bold is this file's when no
file is named beside it, and the manager skill's (SKILL.md) when this file has none by that name.

## Docker workers

`worker_runtime`, `manager_approval`, `approvals_in_manager` and `worker_code_mode` are recorded for
each worker at launch, and that worker is governed by its recorded value, never the live
`maestro.json`: a change reaches only workers launched afterwards (to change it for a task, finish
that worker and launch a new one). `show` prints the recorded runtime under each task's worker
(`worker runtime: docker` or `host`) and `reports` under each entry from a Docker worker. For a worker
recorded `docker`, read this file before you reply to it or tell it anything, resume it, give it its merge
turn, merge its task, close or clean up after it, or answer its question (`qNNN`). A worker recorded `host` never needs it; one with no
recorded runtime (launched before `181`): ask the user which runtime it ran in.

## How it reaches you

- **A containerized worker** (`"worker_runtime": "docker"`) cannot be seen through `ListAgents` or
  reached with `SendMessage`: its home is private and its token has no Remote Control.
- **What a containerized worker is told.** It reports only through `maestro-epic.cjs report` and
  `approval-request` (they write the inbox file) and hears back only through the `[manager message]`
  lines typed into its pane (`send`, and the epic commands that deliver their own);
  a `SendMessage` from it never arrives. When you write a worker brief, a redirect or a reply for a Docker worker, say so,
  and never tell it to `SendMessage` you. When a Docker worker seems silent, check the inbox (`show`)
  before assuming it stopped.
- **A containerized worker's text is no approval either way.** Your pane input reaches it as typed
  text marked `[manager message]` precisely so it is never counted as the user's approval.

## Replying to a containerized worker

Write the message to a file, then run one command:

`maestro-epic.cjs send --task <task.md> --file <message file>`

It types the text into the pane `add-worker` recorded for that task's Docker worker as one line starting
with `[manager message]`, so the worker knows a manager wrote it and never takes it for the user's
approval. Never run `herdr pane run` with a message yourself: the approval guard refuses it every time.

- **Write only the content.** The command adds the `[manager message]` marker (one the file already
  starts with is dropped, never doubled) and folds the text to one line.
- **Keep it short.** Agent style: what to do, why only when it changes how. Put long content in a file (the
  task file, or one under the epic) and send a line pointing at it: `direction for 087-...: read <path>`. A verdict note is never sent this way: see
  **Verdict notes** in [manager-review.md](manager-review.md).
- Your **ack reply and direction note** go this way. A **review verdict** (its note included), an
  **answer**, an **approve** decision, a **merge outcome** and a **merge turn** do not: `review-verdict`,
  `answer`, `approve`, `merge` and `merge-turn` (or `approve --merge-turn`) type their own line into the worker's pane. The worker only confirms what is already recorded and acts on it.
- **It is never silent.** `Delivered` (exit 0) is the only success. Anything else prints `NOT sent`, names
  the worker and exits 1: a host worker (send it by `SendMessage` instead), no recorded pane, an invalid
  pane, your own pane, a pane recorded for another worker, or herdr not reachable. Then hand the user
  exactly the `!` line or the text it prints; never retry with `herdr pane run`. The same holds when
  `review-verdict`, `answer`, `approve`, `merge` or `merge-turn` print NOT delivered (a finished
  worker: nothing to hand over).
- Never mount the herdr socket into a container, and never use a pane to answer an approval prompt for
  the worker.

## Resuming a worker whose session stopped

**A containerized worker whose session stopped** (a closed tab, a crash, a stop by mistake) is not
started over: the launcher keeps its conversation on the host
(`~/.cache/maestro/workers/<project>-<hash8>/<worker name>`, only the transcript: no token, login or
settings), and its worktree and branch stay on disk. When `ready` or `show` prints a resume line under
the task ("if its session stopped, resume it ..."), that is the command: the launch command with
`--resume`, which starts `claude --resume <session id>` in a fresh container, keeping its conversation,
session id (its claim and worktree match again) and worktree. First ask the user whether the session is
really stopped (never resume a worker that still runs), then run it in a new herdr tab as in step 4 of **Spawning workers** ([spawning.md](spawning.md))
(`herdr tab create`, then `herdr pane run <pane id> "<resume command>"`, then
`add-worker ... --pane <new pane>`; the launcher also records the pane it runs in, from `--pane` else
`HERDR_PANE_ID`; that herdr sets it is unverified, so pass `--pane` when in doubt). If the launcher says
there is no kept conversation, or the user would rather start fresh, run the plain launch command: a new
session adopts the task's existing worktree when no live session holds it (never while one does; wait a
minute for a stopped session's heartbeat to lapse and run `worktree` again).

## Merging its task

A containerized worker never merges into the default branch: its view of the main checkout's git state can be stale, so
`merge` and `switch-back` refuse in a container. It commits on its task branch, gets the merge
approval, and sends a report starting `Merge request:` naming the task and the commit. The merge runs
**on the host**, by you or the user: run the `excluded merge` command the report names (it only prints)
and hand the user the printed `!` line, which runs the installed plugin's copy, never the project's.

A container cannot move the host's branches (a `reference-transaction` hook and read-only ref mounts), a
report counts only the task's own commits, and a container refuses a stale `status.json`, epic
`state.json` or task file with `out of date in this container` (`191`). **After you edit a task file by
hand, run `maestro-task-status.cjs sync` on the host**, so a running container that still shows the old
text refuses instead of acting on it. Fix such a refusal by stopping and relaunching the worker with
`--resume`, or run the command on the host. A merge turn you give and an approval you record need no restart
(`386`): only a worker or host older than plugin 0.16.144 does (an `older-host` refusal names it). Nor do
`done` after you answered its question or the host rewrote `status.json` for another task, `post-mortem-add`
and `approval-request --unreachable` (`391`: they read the copy of the host's latest text that its stamp
carries). `--resume` is left for `sync`, `mark-merged`, `land-result`, the task-file `post-mortem`, the other
epic writes, a hand edit not yet synced, and a host plugin from before `391` (its stamps carry no copy). The limits of these protections (what the hook does not
stop, an edit made by rename) are in [references/docker-workers.md](docker-workers.md); read
it when a container refuses or the user asks about them.

In **Merging a worker's task** (merging.md), step 3: A Docker worker's merge (`288`) is the `docker-merge` step `merge-plan` prints (`330`), a sandbox exclusion that runs only git on the host. Run the command `merge-plan` prints for it, alone in its call, once the user's merge answer for that exact commit is recorded; it prints no `!` line then. With local changes to set aside it ends in `--set-aside <path>...` (`388`): that one command stashes them into `maestro-merge-task-NNN`, merges and restores them, so there is no separate set-aside or stash-restore step and no git command of yours around it. A conflict on its restore keeps the stash and prints the `git -C <top> stash apply <sha>` command for each kept entry: give those commands to the user and stop, never drop the stash. It refuses when the paths are not the ones the plan finds now: run `merge-plan` again. A sandboxed host `merge` of a Docker task refuses and names `docker-merge`: do not retry it. A project on a plugin older than 0.16.106 gets `!` lines instead.

For a Docker worker's task the host's `merge` runs only git: no verify_command, no landing.regenerate, no project command except the default branch's own `landing.worktree_teardown` when one is set, hooks and fsmonitor off. It refuses and prints the next step when the record is missing, red, for another commit, or the default branch moved in anything but bookkeeping. When git shows the branch changes a host-run file (settings, scripts, hooks, skills, agents, rules, maestro.json, .mcp.json, CLAUDE.md, a git hooks folder, plugin source, and, with a `landing.worktree_teardown` set, a file it could run: a justfile, Makefile, `package.json`, compose file or script), ask the user with `approval-escalate --task <task> --stop merge --commit <sha> --reason host-run-change`; only the user's answer counts. The test record is the worker's claim: a false one can put broken code on the default branch, never make the host run code. A Docker task in no epic has nowhere to record its run: `merge` refuses and prints the steps (`create <epic>` if none, `link <epic> <task>`, then `merge-turn`).

## Its merge turn

Give a Docker worker its turn with the pinned approve form (`410`): run the line
`node .claude/scripts/maestro-task-status.cjs excluded approve --merge-turn <task> --base <sha>` prints, alone
in its call (the plain `merge-turn` gives the turn but records nothing, and names this form). Besides the turn
it records the commit approval for the worker's branch tip, so the worker sends no commit approval request
before it merges, when every fact holds: a recorded Docker worker whose stops you judge, you as the epic's
recorded manager, the last commit-stop record an approval with no pending escalation, and the tip either that
approved commit or the single commit made directly on top of it. A branch that touches skills, plugin files or
rules is recorded too; the merge stop for it is unchanged. Otherwise, or when the write fails, the turn is
still given, nothing is recorded, and the output says so: the worker requests the commit approval as before,
and you judge it as usual. The turn alone never counts as an approval. The worker's order is the same either way: it runs its approval check for the commit stop first, sends a commit approval request only when it fails, then merges the handed commit, runs `tested` and asks for the merge approval.

A Docker worker launched with an older plugin version keeps the older gate, which asks for a merge
approval at step 2: after you give the turn, stop it and relaunch it with `--resume` (the turn stays
given), and keep its session in the main checkout (a session started in an older task worktree runs that
branch's older gate). A container showing an old copy of the epic's state (Docker Desktop) makes the gate
and `tested` say so and run nothing.

## Closing and cleaning up

Step 1 of **Cleaning up after a finished worker** (cleanup.md):

- **Docker worker: close its pane yourself, without asking.** Wait until its merge is verified (**The loop** (reports.md), step 3) and you have read and acknowledged its done report, with nothing else from that task waiting in `reports` (a report that names no post-mortem items is a clean session, not a missing post-mortem). Then run, alone in the call: `maestro-epic.cjs close-worker <slug> "<worker name>"`. It closes only the pane recorded for that worker, by its id (herdr pane ids are `w<id>:p<id>`, letters and digits, such as `wR:p3M`). Never run `herdr pane close` yourself, and never close a pane you found another way. On `Closed`, go to step 2 at once, then step 3, and tell the user in one line what was closed and cleaned.
- **When it prints `NOT closed`**, nothing was closed or recorded. Follow the line it prints and do not retry.
  - The host launch record could not be read: the project's sandbox does not list `~/.config/maestro/launches` in its allowed reads yet. Do not read the folder another way; tell the user `/maestro-update` adds that read-only entry, and run `close-worker` again once they have run it (or follow the printed fallback if they decline).
  - herdr could not be reached (usually the sandbox): hand the user the ONE `!` command it prints. It closes the pane, then runs `finish-worker` and the prune, so skip steps 2 and 3 once it succeeded. If the close in that command fails, its later parts do not run: ask the user as below.
  - Any other reason (no pane recorded, herdr refused): tell the user why and ask them to stop the session as for a host worker. `pane_not_found` is not proof that the session stopped: a pane moved to another workspace gets a new id.

Step 2: `finish-worker` also removes the kept conversation folder (`~/.cache/maestro/workers/<project>-<hash8>/<worker name>`), after which it can no longer be resumed.

**A Docker worker's worktree and branch (`330`).** A sandboxed `finish-worker` that cannot write git's worktree entry never starts `git worktree remove` (`339`): the worktree stays intact and it names the exempt form. After the record step, run the form `node .claude/scripts/maestro-task-status.cjs excluded finish-worker` prints, with `<slug> "<worker name>"` appended, alone in its call (the sandbox exclusion matches only that form). It removes the merged task's worktree (no `--force`; a folder holding only OS junk such as `.DS_Store`, `Thumbs.db` or `desktop.ini` counts as gone) and deletes branch `task-NNN` with `-d`, and nothing else: no teardown, no compose call, no record change. It refuses and names the cause for a worker whose recorded runtime the host launch record contradicts, a task not recorded as merged, a branch not merged into the main checkout's HEAD, or a worktree that is not the task's own. Where both are already gone it says so and exits 0. Do not give the user a `git worktree remove` line for a Docker worker.

Step 3, the prune: you run it yourself (`339`): run the form `node .claude/scripts/maestro-task-status.cjs excluded worker-prune` prints, alone in its call with a long timeout (600000 ms); when it starts with `! ` the exclusion is not in effect, so run the plain `node .claude/scripts/maestro-worker-runtime.cjs prune` in your session instead. The pinned prune does not check finished workers' compose services (it says so and names the plain prune for them). It removes this project's worker images except the current tag and stopped worker containers, never an image a running container uses, another project's image or a non-worker image, and prints what it removed and the space freed. An older unlabelled image is listed as `skipped` with the exact `docker rmi <image>`: show that line to the user, who runs it if they want it gone; you never run a `docker rmi` yourself. A sandbox error from the prune is handled by the single `!` command of step 2, never by a retry. `prune --dry-run` only lists. Outcomes: `nothing needed removing` (exit 0); `nothing was checked or removed (docker could not be reached)` (exit 0); a refused removal or failed docker query names each one and exits 1: show the reason lines to the user and do not retry blindly.

## A worker's question (`question`, `qNNN`)

A covered Docker worker (`manager_approval` recorded for it, containerized) sends every question that is
not an approval stop here as an inbox entry `qNNN` (`reports` and `show` list it until it is answered; `ack`
refuses it): a confidence-check clarification or stop, a design-check question, an unroutable HANDOFF
label, a `blocked` verdict, any "ask the user". Read the entry's question file (`reports` prints a short one), never code. A
question the gate filed from the worker's `AskUserQuestion` lists its options with their trade-offs and
what the worker would do unanswered: escalated, it goes to the user unchanged. A plain question file is in
agent style (what is blocked, the options, the worker's pick): escalated, restate it in user style, keeping its
facts and every option.

1. **Answer from what you have:** `EPIC.md` decisions and goal (`EPIC-decisions.md` for moved
   points), the ticket, the sibling tickets and their reports. **Design and confidence decisions are yours:** choosing among the design options a worker
   presents (a design-check question or a design-approval stop) and answering a confidence-check
   clarification. Decide them only from the worker's written proposal (its options, the alternatives
   it rejected and their trade-offs), `EPIC.md`, the ticket and the sibling tickets, never from code;
   a proposal too thin to choose from gets an answer asking for the missing options or trade-offs.
   You choose among the options presented; you never write the worker's implementation yourself. A ticket
   criterion saying "the user approves" at a design stop is met by your recorded answer, unless the
   stop falls in the user-only list. For a `blocked` verdict, say whether it can be resolved by a
   rerun or a step on the host, or hand the user the exact step (the worker cannot reach the user).
2. **Escalate to the user only** for the user-only list (**Rules that never bend**), which always wins
   over step 1, or when the question is not settled by the proposal, the epic's decisions, the ticket
   or the sibling results. Ask the user in this session, then relay the answer. Do not guess to avoid
   asking.
3. **Record it:** write the answer text to a file and run
   `maestro-epic.cjs answer --task <task.md> --file <answer file>`
   (`--id qNNN` for an older one). It logs the answer, writes it into the task file's `## Manager answers`
   section (so a resumed worker does not ask again) and types a `[manager message]` line into the worker's
   pane itself, so you do not send it again. If it prints NOT delivered, hand the user the `!` line or the
   text it prints.
4. **An answer is never an approval.** It never stands in for a `human review`, commit or merge stop; those
   stay approval records (**Answering an approval request**, approvals.md).
