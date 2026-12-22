# The host's writes into an epic's worker-writable folders refuse symbolic links instead of following them

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Post-mortem p076. A Docker worker can write the epic folder through its bind mount. The host already refuses links when it reads a worker's test result (.tested), but its other writes under an epic or task-scope folder act by path and follow links: .verdicts/ (the verdict file and the folder's .gitignore), .answers/, .merge-turns/ (folder, .gitignore, turn file create, prune unlink), the inbox (a linked inbox folder still redirects a new entry), the stamp folder that the shared stamped-write helper creates and writes beside state.json and post-mortem.json (its name is predictable, so a planted link makes the host's next state write empty the link's target), and the lock owner file. Example: a worker plants .verdicts/<next verdict id>-<task>.json as a link to a file elsewhere the host can write; the manager's next verdict overwrites that file with JSON. Scope: every host write, create, mkdir and unlink under an epic or task-scope folder. Start with an inventory in the done report marking each writer as sandboxed or run from a sandbox-excluded command (approve, approval-escalate, finish-worker, docker-merge's bookkeeping), and fix the excluded ones first. Reuse the descriptor-based safe-write method from task 310 (today private to the worktree-prepare module and tied to a worktree root): move it to one shared module that both use, as a behaviour-preserving guarded split. The user decided the fix goes into the shared stamped-write helper itself, which becomes guarded; it is also used for the task tracker's status.json writes and the merge's stamp of the tracker, so those callers are in scope and tested. New guarded-files.txt lines (the shared module and the stamp helper) are given to the user as exact text in the done report, per EPIC.md, unless the user says the worker adds them. Host reads of .verdicts and .answers that follow links get the same check. Each refusal's message names the path and what to do. Docker Desktop's virtiofs naming (task 329) keeps working for files the host creates. Code and tests, plugin libs and mirrors, plugin.json patch bump, and a guard-design catalogue row.

## Acceptance criteria

- [ ] The done report has the inventory of host writers under epic and task-scope folders, each marked sandboxed or excluded
- [ ] For each of .verdicts, .answers, .merge-turns, the inbox, the stamp folder and the lock owner file, a test plants a symbolic link (as the folder, and as the target file) and shows the host refuses and writes nothing outside the epic folder
- [ ] A hard-linked target file is refused the same way
- [ ] A link planted in the task tracker's stamp folder is refused the same way, and the tracker's stamped writes (tasks and the merge's stamp) still pass their existing tests
- [ ] Normal manager operations (review-verdict, answer, merge-turn, ack, report, approve, finish-worker) still pass their existing tests
- [ ] The 310 worktree-prepare tests pass unchanged except import paths
- [ ] guard-design gets a row naming the folders, the method and what is still not covered; the guarded-files.txt lines are in the done report for the user
- [ ] plugin.json patch bumped; full verification at the landing

## Touched surfaces

- apps/maestro/src/core/epics.ts (guarded)
- apps/maestro/src/core/merge-turn-files.ts (guarded)
- apps/maestro/src/core/shared-stamp.ts (becomes guarded)
- apps/maestro/src/core/worktree-footprint.ts (guarded) and a new shared no-follow module (guarded)
- apps/maestro/src/core/tasks.ts (stamp callers)
- .claude/skills/guard-design/ (SKILL.md row; guarded-files.txt lines are the user's)
- tests
- plugin libs and .claude/scripts mirrors (generated)
- plugins/maestro/.claude-plugin/plugin.json (version)

## Blocked by

- `386-a-docker-worker-s-approval-request-and-approval-check-see-the-host-s-latest-state-right-after-a-merge-turn-is-given-or-an-approval-is-recorded-again-and-the-restart-advice-names-only-the-cases-that-still-need-it.md`

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q059 (2026-12-21T20:43:44.147Z)

Question:

> # 387: host refresh needed before the commit stop
>
> Task 387 changed plugin libs (it is a containerized worker, and its .claude/scripts mirrors are read-only), so the landing's step 5 needs the host refresh. Please have this run on the HOST, exactly as written:
>
> ! pnpm --dir /home/superadmin/gits/maestro-task-387 refresh:runtime
>
> Then reply that it ran, with its output or exit status. I will then re-run the parity test and the affected tests, and request the commit approval.
>
> If unanswered: I wait. Nothing is committed until the refresh has run.
>
> Separately (not a question): my post-mortem-add calls were refused because post-mortem.json is out of date in this container. The two items are written into done report r277 under "Post-mortem notes" for you to record on the host.

Answer:

> The user ran pnpm --dir /home/superadmin/gits/maestro-task-387 refresh:runtime on the host and reported it done. Re-run the parity test and affected tests, then continue your merge turn: commit approval first. Your two post-mortem notes are recorded on the host as p100 and p101.
