Read from the manager skill's event table (SKILL.md) before you start worker sessions: on opening or resuming an epic, and when a finished task frees a slot. `maestro-epic.cjs <args>` means
`node "<manager skill dir>/../../scripts/maestro-epic.cjs" <args>`. A section named in bold is this file's when no file is named beside it, and the manager skill's (SKILL.md) when this file has none by that name.

## Spawning workers

You start the epic's worker sessions yourself instead of the user opening one per task. Each worker
is a normal named `/maestro` session in its own herdr tab; you start it and record it. You end one
yourself only as **Cleaning up after a finished worker** (cleanup.md) says: a Docker worker, after its verified merge.

0. **Merge plan first.** `EPIC.md` must hold a **merge-plan table**, one row
   per task not merged yet (merged rows: `EPIC-decisions.md`): merge order, base branch (the default
   branch is what `origin/HEAD` points at, never a guessed main or master; with origin/HEAD unset,
   landing refuses until the user runs `git remote set-head origin --auto`), who bumps shared version
   files (when the project requires a bump, each worker in its own commit, checked again against the
   handed commit in its merge turn), and the touched surfaces it shares
   with siblings (each task's `## Touched surfaces`; a version or generated file always counts as shared).
   Missing or stale: write it and show the user; a remaining row citing a moved task is not
   stale.

   Order each overlap (`blockedBy` edge or merge order), run the **Epic boundaries** (epic-boundaries.md) start step,
   then spawn in the table's order.
1. **List what can start:** `maestro-epic.cjs ready <slug>` (add `--cap <n>` only when the user asked
   for a different limit; without it the cap is the project's `max_parallel_workers` in
   `.claude/maestro.json`, default 5, which the command reads itself). It prints the ready tasks no
   session has claimed, oldest first, each with its worker name and exact launch command, marked
   `[spawn]` while a slot is free and `[waits for a slot]` after that. Running tasks and tasks spawned
   but not claimed yet count against the cap. A task whose blockers are all done but not all **merged**
   is never ready: it shows as `waiting on merge: <blockers> done but not merged`, because a worker
   started now would branch from a base without that code. Unblock it by merging the blocker (the user
   asks for the worker's `merge`; a containerized worker's merge runs on the host, **Merging a
   worker's task**) or, after a hand merge,
   `node .claude/scripts/maestro-task-status.cjs mark-merged <blocker.md>`; then run `ready` again.
   Never edit `status.json` to skip this. Nothing marked `[spawn]`: say so and stop.

   **Landing results.** `ready` and `show` print each task's recorded result (`pr-opened` or `refused`
   with the reason, always; `merged` only while a worker, session or unmerged flag keeps the row, else
   counted on one line that `--all` expands), written only by the task-status command. A blocker whose pull request is
   open keeps its dependents waiting, in an epic or not (`waiting on merge: PR <url> open`); see **A pull
   request was merged** for `mark-merged` and `--merged-as`.
2. **Check for herdr**, in this order, one command per call. Any check failing means the **fallback**
   below:
   1. `command -v herdr`. Nothing found: the sandbox may only hide the binary (unless the project's
      `allowRead` lists it), so run `test "${HERDR_ENV:-}" = 1`. When it is `1`, herdr is installed and you
      are inside it, just blocked by the sandbox: use the fallback and tell the user *"herdr is running,
      but this project's sandbox can't see it; run /maestro-update, which offers the `--herdr` sandbox
      entries"*, not the install guidance. Only when `HERDR_ENV` isn't `1` either is herdr not installed.
   2. `test "${HERDR_ENV:-}" = 1`: this session runs inside a herdr pane. When it isn't `1` use the fallback even if a
      herdr server is running, and tell the user to start a Claude session inside herdr and run
      `/maestro-manager` there to have workers spawned. Never create a workspace to work around this.
   3. `herdr status server`, then read its output. The server is running only when the output contains
      the line `status: running`; anything else (`status: not running`, an error, a socket the sandbox
      blocks) means the fallback. Never go by the exit code: it is 0 even when the server is down.
3. **Ask once, or start without asking.** Read `auto_spawn_workers` in `.claude/maestro.json` (only the
   boolean `true` is on; absent or anything else is off).
   - **Off (default):** ask once, naming the `[spawn]` tasks and their worker names, whether to start
     them now. Never spawn more than the `[spawn]` lines, and never more than the user agreed to.
   - **On:** do not ask. Start every task `ready` marks `[spawn]`, nothing else: the merge plan's order,
     the epic start boundary (step 0), the cap, and the merge waits all still decide what that is, and a
     task `waiting on merge` or `[waits for a slot]` stays unstarted. A launch the user must finish is
     still handed to the user: the `! git ... worktree add ...` command of step 4.0, a missing token or
     image, and every fallback below; record nothing for it until the user says it ran. When you have
     started workers, tell the user in one line which ones (names and tasks). This applies when you open or resume the epic and
     each time a finished task frees a slot (**The loop** (reports.md), step 5).
4. **For each task you start**, one command per call, in this order:
   0. **Host workers only: make the task's worktree first.** `ready` prints a `1. prepare` line for each
      host task. The task file must be committed on the default branch (the worktree starts from it; the
      command refuses and creates nothing otherwise), except a task file git ignores (an ignored-mode
      install; the line says so): do not commit it, the command copies it, with the ignored `.claude`
      scripts, skills and settings the worker needs, into the worktree. Run that command exactly as
      printed, alone in the call (no `cd`, pipe, redirect, `$(...)`, environment prefix or second command),
      or it stays sandboxed and prints SANDBOX-BLOCKED; a printed line starting `! ` is the user's to run.
      It creates the task's worktree and branch `task-NNN` (the one the worker's orchestrator would have
      made) and writes the worktree's commit grant into that worktree's own gitignored
      `.claude/settings.local.json`. Never launch a host worker from the main checkout, or before the
      grant exists: it gets no task worktree and no commit grant; prepare the worktree, then start the
      worker there. **Unless the prepare command's output is clean** (it prints `NOT ready`,
      `NOT copied`, `STOP:`, `advance-branch NOT granted`, a `! git ... worktree add ...` line, or another
      `!` line), or a host worker's commit fails because its branch ref cannot be updated, or the user
      asks what the grant contains, read [host-worktree.md](host-worktree.md) and
      follow it before you launch. Its command rules, in short:
      - A `! git ... worktree add ...` line is the user's: record nothing for that task, and after the
        user says it ran, run the prepare command again; never run it yourself or launch before it.
      - `STOP:` naming one sandboxed pnpm command (`GUARDRAILS_PNPM_STORE`): run it yourself, exactly as
        printed, once, alone in its call, only when your sandbox can write the task worktree; otherwise,
        or on a non-zero exit, relay the `!` command the notice names. Never install another way.
      - `advance-branch NOT granted`: hand the user the printed `! ... --apply --user-settings` command or
        the printed `!` prepare command; never run either yourself.

      **A host worker is not isolated.** The worktree's settings file holds the commit grant; it is not
      a boundary. Claude Code lets a session in a linked worktree write the main checkout's branches and
      almost all of its `.git`, and every folder the main checkout's own `.claude/settings.local.json`
      grants, which can include main's source files. A host worker is for a task the user trusts with
      the main checkout; when isolation matters, the answer is the Docker runtime. Say so when the user
      chooses a runtime or asks what a worker can reach. Details, and what was not tested:
      [`../maestro-install/references/sandbox.md`](../../maestro-install/references/sandbox.md).
   1. `herdr tab create --workspace "$HERDR_WORKSPACE_ID" --cwd "<launch from>" --label "<worker name>" --no-focus`,
      with the directory `ready` printed on that task's `2. launch from` line (a host worker's own task
      worktree, so its session loads that worktree's grant; a Docker worker's is the main checkout).
      `HERDR_WORKSPACE_ID` is the manager's own workspace, so workers land beside the manager. Take the
      pane id from the JSON output's `result.root_pane.pane_id`, never from an example or the sidebar
      order.
   2. `herdr pane run <pane id> "<launch command>"`, the launch command exactly as `ready` printed it
      (`claude -n '<worker name>' '/maestro .claude/maestro-tasks/<task.md>'`; the worker's orchestrator
      finds the worktree already its own and creates no second one; workers need version 0.3.58 or
      later of the project's graph tool, which skips a linked worktree's auto-update itself, so the
      launch sets no environment variable for it). When `.claude/maestro.json` sets `worker_model` (an
      alias such as `sonnet`, `opus` or `haiku`, or a full model id), `ready` adds
      `--model '<worker_model>'` to every launch command; never add or edit the flag yourself.

      **Docker runtime.** With `"worker_runtime": "docker"` (default `"host"`), `ready` prints a
      `node .claude/scripts/maestro-worker-runtime.cjs run ...` launch line instead: read
      **Launching a Docker worker** in [docker-workers.md](docker-workers.md) before you run it. Read the
      whole file when the launcher prints a setup, image or `maestro worker:` message, when the user sets up or asks about the Docker
      runtime or one of its settings, or when a container command refuses with `out of date in this
      container`.
   3. `maestro-epic.cjs add-worker <slug> "<worker name>" --task <task.md> --pane <pane id>`, with the
      pane id from step 1. Recording it keeps a second worker from being spawned for the same task
      before the first one claims it, and the pane is where `send` types your replies to a containerized
      worker. `show` lists it as `(pane <id>)`. Without herdr there is no pane: leave `--pane` out.

   If a herdr command fails part way, stop spawning, record nothing for that task, and use the fallback
   for it and the rest.
5. **Tell the user** which workers started, that each worker's permission prompts appear in its own
   herdr tab (herdr's sidebar shows the ones blocked on them), that its reviews and approvals appear in
   this manager session when `approvals_in_manager` or `manager_approval` was recorded at its launch
   (else in its tab too), and that you never answer a permission prompt on a worker's behalf.

**Fallback (no herdr, not running inside herdr, or the server is unreachable).** Do not fail and do
not try to install or start it. For a host task, run its prepare command first (step 4.0, with the same
`!` hand-off). Then print each `[spawn]` task's launch command exactly as `ready` printed it, with the
directory to run it from (the task's worktree for a host worker), and tell the user to run each in its
own terminal. When the cause was `HERDR_ENV=1` with a hidden binary, stop there: the `/maestro-update`
message above replaces the install guidance. Otherwise point to
[`../maestro-install/references/herdr.md`](../../maestro-install/references/herdr.md) and say the user
installs herdr and runs `herdr integration install claude` themselves with `!`, since both change things
outside the project. Record a worker with `add-worker` only once the user says they started it.

**A spawned worker that never claims its task** is listed by `ready` as "spawned as ..., not claimed
yet" and keeps its slot. If its name has no live `ListAgents` entry, ask the user whether it failed to
start; on yes, `maestro-epic.cjs remove-worker <slug> "<worker name>"` frees the task for the next spawn.

**A launch failure (`launch-failed`, `fNNN`).** The Docker launcher refused to start a worker before its
container started (nothing ran) and filed an inbox entry. Read its file: it names the task, the worker, the
reason, the launcher's message and the recovery steps. Fix the cause with the user (a missing token, image
or setting is the user's to set up), run the printed `remove-worker` and relaunch lines as step 4 above
does (a new tab, then `add-worker`), then `ack` the entry. A second refusal for the same reason adds no
entry while this one waits.

**A Docker worker whose session stopped** is resumed, not started over: when `ready` or `show` prints a
resume line under its task, read **Resuming a worker whose session stopped** in
[containerized-worker.md](containerized-worker.md) first.
