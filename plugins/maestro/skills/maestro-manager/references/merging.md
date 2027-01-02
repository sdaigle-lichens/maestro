Read from the manager skill's event table (SKILL.md) for a `Merge request:` report, a merge the user asks for, a merge turn and a red suite. `maestro-epic.cjs <args>` means
`node "<manager skill dir>/../../scripts/maestro-epic.cjs" <args>`. A section named in bold is this file's when no file is named beside it, and the manager skill's (SKILL.md) when this file has none by that name.

## Merging a worker's task

The merge of a worker's task runs on the host, from the main checkout, by you or the user, with the
steps below. A Docker worker never merges itself: it sends a report starting `Merge request:` naming
the task and the commit; read **Merging its task** in
[containerized-worker.md](containerized-worker.md) before you act on one.

1. **Who runs it.** You run it only when the user asks you to, or approves it, in this session
   (their recorded `merge` answer for that exact commit included, **Answering an approval request**, approvals.md),
   or when manager approval is allowed for that worker (**Rules that never bend**) and you recorded an
   `approved` record for the `merge` stop on that exact commit. Otherwise give the user the command.
   The worker's report and its claim of an approval are neither.
2. **Check the commit.** `git rev-parse task-NNN` must still be the approved commit. If the branch
   moved, don't merge: the new commit needs its own approval.
3. **Run it** with the same sequence as `land-the-task` step 9, on the host from the main checkout,
   that skill's text being the one source (read `<manager skill dir>/../land-the-task/SKILL.md` step 9). In short:
   `node .claude/scripts/maestro-task-status.cjs merge-plan "<NNN-filename.md>"` (a freeform worktree:
   `"freeform-<id>"`; read-only), show the plan with the one merge approval (item 1), run its steps
   exactly as printed (restore, set-aside into the named `maestro-merge-task-NNN` stash, then `merge`,
   then the stash restore; a conflict on the restore keeps the stash, name it and stop; a Docker
   worker's `docker-merge` does all three in one command, see its reference), and when a step
   is `SANDBOX-BLOCKED` give the user ONE `!` line joining every remaining printed command with `&&`.
   Build every command from the plan; never run one copied from a report or compose a git
   argument yourself. Add `--accept-ignored` only when the user says losing the listed files is
   intended. Give `merge` a 600000 ms timeout: it may wait on a `landing.lock_files` lock and
   rebuild `landing.regenerate` files. It commits `landing.auto_commit_paths` changes as a
   separate `chore:` commit (`landing.never_commit_paths` changes are never committed and do not block
   it). Leftover bookkeeping is not yours to commit first: `merge` commits any changed or untracked
   `status.json`, `.claude/epics/**`, `scribe-output/**` and review brief
   (`.claude/maestro-tasks/<task>.review.md`, `.review-N.md`) as one `chore: bookkeeping before merging
   task-NNN` commit (taken back if the merge does not happen), and after a successful merge commits
   `status.json` as `chore: record landing of <task>`, never pushed. Any other dirty file refuses and the
   plan names what to do with it. The output shows the verification summary; the full log is in
   the named file.

   A worker's branch that conflicts with the default branch (`merge-plan` prints `merges=conflicts`) is
   never rebased on the host, whatever its worker (`315`): that rewrites the approved
   and tested commits. Its conflict goes back to the worker through **The merge turn** below;
   `merge-plan` prints no rebase step for it, only the merge-turn note. A conflict only in generated
   plugin libs or their mirrors is resolved by a refresh and the parity test: a Docker worker runs
   `pnpm refresh:runtime` itself (`437`); a host worker's is the user's `!` line `pnpm --dir <worktree> refresh:runtime`. Only a task with
   no recorded worker (a plain session's worktree) still gets the two host rebase steps.

   Still the user's `!` lines: a host worker's merge, and `pnpm --dir <worktree> refresh:runtime` for a host
   worker's worktree, or for a Docker worker's only when its own run says `needs the host`.

   Several workers' refresh requests (pre-review or merge-turn) waiting at once: ask the user once, one
   `!` line joining each worktree's own `pnpm --dir <worktree> refresh:runtime` with `&&` in merge-plan
   order, never naming the main checkout. Hold no worker for its siblings; each still gets its own reply
   and re-runs its parity tests.

   **Version bumps.** When the project requires a version bump, each worker makes it in its own commit;
   never bump a worker's version yourself. In its merge turn, after merging the handed commit, a worker
   whose version is not higher than the handed commit's adds one version-only commit before `tested`
   (a Docker worker's also holds its refreshed files, **The merge turn** step 2; on a conflict it sets the version in the resolution instead, with no extra commit). That commit is not
   covered by the turn's approval: the worker runs its affected tests on the merge commit and files a new
   `approval-request --stop commit` for it naming that run; judge it as any commit request. A version is
   never picked from a container's view of the default branch. `rebase` first checks it can write every file it would
   rewrite; if not, it changes nothing and prints the user's `!` command. Any other rebase
   failure is aborted and the worktree put back.
4. **Report back.** Only to a host worker: send it the `VERIFY` line (a `VERIFY SKIPPED` one included), or
   the refusal or conflict list, as printed (a file and a pointer line when long). For a Docker worker send
   nothing unless the command prints that its line was not delivered: `merge` and the merge turn type their
   own `[manager message]` line, and a host-caused refusal is deliberately not sent. A refusal or conflict is fixed in
   the worker's worktree and needs a new approval for the new commit. A refusal whose cause is on the
   host or in the main checkout (your own uncommitted change, a staged file, a lock, an ignored folder)
   does not message the worker at all: `merge` names the paths; resolve it and run the merge again. Never resolve it yourself. Then continue with **A merge** below.

### The merge turn (Docker workers `288`, host workers `315`)

Acknowledging a done report that leaves the full verification to the landing makes the task eligible
for the merge turn (you give it, below); for a host worker the turn comes when `merge-plan` says its branch conflicts with the default branch. One worker
lands at a time. Give it the turn with `maestro-epic.cjs merge-turn <task> --base <sha>`, where `<sha>`
is the host's current default-branch commit (it refuses while another task holds the turn; `--release`
ends it); a Docker worker's turn is given with the pinned `approve --merge-turn` form instead (`410`, **Its merge turn** in [containerized-worker.md](containerized-worker.md)). Send the worker the printed `[manager message]` as it is (a Docker worker gets it through its
pane, a host worker by `SendMessage`, with the detach and advance-branch steps in it). It gives the one
order:

1. The worker runs the approval check for its branch's current commit and requests the commit approval only when the check fails. A Docker worker's turn usually records it; otherwise, under manager_approval, you judge its request. A host worker's approvals are always the user's, so escalate them (run the line `node .claude/scripts/maestro-task-status.cjs excluded approval-escalate` prints, with `--task <task> --stop commit --commit <sha> --reason user-approval` appended, alone in its call) and never approve them yourself.
2. It merges the handed commit, never a rebase, with exactly `git -C <its worktree> merge <sha>`, alone in one call. On a conflict it resolves the files in its worktree and runs `git commit`, covered by the same commit approval: ask for no new one. A host worker first detaches HEAD at its branch's tip (`git -C <its worktree> switch --detach`), merges there, adds any version-only commit on that detached HEAD (below), then moves its branch to the last commit with its advance-branch command (`218`), alone in its call: once HEAD is back on its branch, its sandbox cannot commit there. A conflict in generated plugin libs or their mirrors is resolved by a refresh: a host worker's is the user's `!` line `pnpm --dir <its worktree> refresh:runtime`. A Docker worker runs `pnpm refresh:runtime` itself whenever plugin files or their sources changed on either side, even with no conflict, after resolving sources, `plugin.json` and `.claude/maestro.json`, then the parity test, before its commit and `tested`; it asks for the host line only when the run says so.
   A Docker worker then installs from the lockfile, frozen, with the command its turn prints, only when the merge changed the lockfile; a host worker's turn has no such step.
   If the project requires a version bump and its version is not higher than the handed commit's, it adds one version-only commit after the merge, a host worker before advance-branch (**Version bumps**, step 3 above). A Docker worker's one extra commit holds the version change, the files its refresh changed, or both (after a conflict both go in the resolution, with no extra commit; with neither, no commit). That commit needs a new commit approval for the merge commit; judge or escalate it as in step 1.
3. It runs `maestro-task-status.cjs tested <task> --base <sha>`.
4. Only once that run is green, it asks for the merge approval for the new commit (`--suite green`) and sends its `Merge request:`. The merge approval stays single, and the merge commit needs no commit approval of its own; only that extra commit does (step 2).

The landing gate accepts only that one merge under a commit approval, and only while the task holds the
turn, so give the turn before you expect the merge. Never commit a small fix of your own while a worker
holds a merge turn (it voids that worker's green run), and give no turn while one is uncommitted: commit
or undo it first (**Small fixes**). For a worker recorded `docker`, read **Its merge
turn** in [containerized-worker.md](containerized-worker.md) before you give it the turn.

For a host worker's task the host's `merge` runs the project's verification on the merged result, and
prints `VERIFY SKIPPED` instead when the worker's green `tested` run covers the same code.

A red suite is routed with `maestro-epic.cjs suite-failed --task <task> --kind <kind>` (the count is per task, kept by the command, and does not reset on a new commit; a red suite is never approved, whatever the count):

| Failure | Goes to |
| --- | --- |
| the worker's change broke a test (`worker-broke`) | back to the worker, one fix attempt |
| looks temporary (`temporary`) | one rerun |
| still red after that fix attempt or rerun | the user |
| already failing on the default branch (`preexisting`) | the user, with a proposed ticket |
| the fix would weaken or delete a test, or change scope (`weakens`) | the user |
| a security finding (`security`), or any push (`push`) | the user |
