# The rebase command checks uncommitted changes first and never suggests erasing them

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Make the task-status `rebase` command safe in a checkout that already has uncommitted changes. This is a change to the command's source code and its messages, with tests, rebuilt generated libraries, refreshed mirrors, a plugin patch version bump, and the documentation of the rule.

In task 399, landing from the main checkout, the task's own file (post-mortem notes) and the task tracker (done mark) were uncommitted, which is normal at that point: the merge commits the bookkeeping later. The branch already contained the default branch. `rebase` still ran git, which refused with "cannot rebase: You have unstaged changes". The command then reported that the checkout could NOT be fully put back, listed the two files as differences, and gave the user a `switch --force` and `reset --hard` command. Running it would have erased the done mark and the notes, although git had changed nothing.

Cause, read from the code and not reproduced in a test yet: only never-commit paths step aside before the rebase; no check looks for other tracked changes; and the comparison after a failure counts changes that were there before as damage. The workers-and-landing skill already states that a checkout with tracked changes before the rebase is never reset; the printed command tells the user to do it anyway. Task 209, which added the restore, decided nothing to the contrary.

Wanted behaviour, in this order:
1. The branch already contains the default branch: say it is up to date, run no git rebase, change nothing and exit 0, whatever is uncommitted.
2. Any uncommitted tracked change, staged or not, other than a never-commit path: refuse before running git and before anything is set aside. This includes Maestro's own bookkeeping and the task's own file. One short message lists every such file, says nothing was changed, and gives the exact next step: commit the named files on the task branch once the user approves, then run `rebase` again. Never commit, stash or discard them. Untracked files alone do not cause this refusal.
3. The existing check that every rewritten file can be written comes after that refusal. When never-commit files would have to step aside, the `!` command printed for a sandboxed session (by this check and after a sandbox failure) is the task-status `rebase` command, not a raw `git rebase`, which git would refuse.
4. Never-commit paths step aside and come back as today.
5. After a failure, report only what differs from the state before the command. When the checkout had tracked changes before, never print a command that discards changes (`reset --hard`, `switch --force`): name what differs, where any set-aside copy is, and leave the decision to the user. Decide this from the state before anything was set aside; the current snapshot is taken afterwards, so its "clean" flag cannot be used for it.

Decided with the user: the task tracker and the task's file are not set aside. The tracker is live state shared by other sessions, and putting an old copy back after a long rebase could overwrite another session's claim or done mark.

## Acceptance criteria

- [ ] An up-to-date branch with uncommitted changes: exit 0, a message saying it is up to date, and every file byte for byte the same.
- [ ] A branch behind the default branch with an uncommitted tracked change, staged or not: refused before git runs, with file contents and the index unchanged. Tests cover a source file, the task tracker and the task's own file.
- [ ] That refusal is one message that names every file and the next step (commit them on the task branch once the user approves, then run `rebase` again).
- [ ] Untracked files alone do not cause the refusal.
- [ ] With a path this session cannot write and a changed never-commit file, the printed `!` command is the task-status `rebase` command.
- [ ] No message contains `reset --hard` or `switch --force` when the checkout had tracked changes before the command; the test makes a rebase fail in a checkout whose only change is a never-commit file.
- [ ] A rebase that fails partway in a checkout that was clean is still aborted and put back as today, a conflict still stops with the files listed, and never-commit files are still handled as today.
- [ ] The landing documentation in the workers-and-landing and task-queue skills describes the new behaviour, and the land-the-task skill's rebase step still matches what the command prints.
- [ ] The generated libraries are rebuilt, the parity test passes after the runtime refresh, and the maestro plugin's patch version is bumped once.

## Touched surfaces

- apps/maestro/src/core/rebase-guard.ts
- plugins/maestro/scripts/maestro-task-status.cjs (the `rebase` command)
- apps/maestro/test/core/ (the existing rebase tests)
- .claude/skills/workers-and-landing/sub-concepts/landing-code.md and .claude/skills/task-queue/sub-concepts/landing.md
- plugins/maestro/skills/land-the-task/SKILL.md (section 3, only if its text no longer matches)
- plugins/maestro/scripts/lib/ and the .claude/scripts mirrors (generated; the user runs the refresh)
- plugins/maestro/.claude-plugin/plugin.json (version)
- parallel OK with the hand-back task written in the same batch: merge that one first, then this one rebases, rebuilds the generated files and takes the next version

## Blocked by

None — can start immediately

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q003 (2026-12-25T18:40:57.843Z)

Question:

> # 402 — host refresh needed before the commit request
>
> Task 402 is done (all plan steps finished, `done` ran); the work is uncommitted in the worktree
> /Users/samuel-d/Documents/gits/maestro-task-402 (branch task-402). It changes plugin-entries code, so the
> `.claude/scripts` mirrors are stale and the parity test fails on them (2 checks; expected).
>
> **Needed:** please have the user run, on the host, exactly:
>
>     ! pnpm --dir /Users/samuel-d/Documents/gits/maestro-task-402 refresh:runtime
>
> then reply that it ran. I will then re-run the parity test and the affected tests, and request the
> commit approval.
>
> **If not answered otherwise I assume:** nothing else is needed before the commit request.

Answer:

> The user ran refresh:runtime for your worktree on the host. Re-run the parity test and the affected tests now, and check that git status shows only files this task should change. Do not commit and do not request the commit approval yet: no Maestro hook has run in the worker containers, and the user has not yet decided whether 401 and 402 finish without them. Send one epic report with: the test results; which plan steps you marked done by hand; for each of those, whether that agent really ran and the last line of its report; and whether those agents loaded their skills themselves, since nothing was injected. Then wait for my message.

### q004 (2026-12-26T02:29:57.968Z)

Question:

> # 402: host runtime refresh needed again before the commit approval
>
> Your steps (1) and (2) are done. The hooks recorded every step after you resumed me: cold review, @test, @reviewer (FAIL: a test, round 3), @test (round 4, one end-to-end test added), @reviewer (SUCCESS) and @scribe. I marked nothing by hand. Two loop-backs happened on the way:
> - @scribe found a real defect: after a failed rebase where the only change was a never-commit file, the automatic put-back still ran switch --force / reset --hard / clean. @backend (round 3) fixed it: restoreAfterFailedRebase now takes hadTrackedChanges, read before anything is set aside.
> - @reviewer asked for an end-to-end test of a clean checkout whose put-back does not finish. @test added it with no change to application code.
>
> Round 3 rebuilt plugins/maestro/scripts/lib/maestro-session.cjs, so the .claude/scripts mirrors are stale again. Parity fails only on those 2 checks: .claude/scripts/lib/maestro-session.cjs and .claude/scripts/maestro-task-status.cjs. I may not run the refresh in this container.
>
> Request: please have the user run this on the host:
>
>     ! pnpm --dir /Users/samuel-d/Documents/gits/maestro-task-402 refresh:runtime
>
> Then I re-run parity and the affected tests, and send the commit approval request with what was run and the result. Nothing is committed yet. Main is not brought in.

Answer:

> The user ran the host refresh in your worktree. Go on: run parity and the affected tests again, then ask for the commit approval with what was run and the result, and leave the full verification to the landing. In that request, name the put-back defect @scribe found, its fix and the tests that cover it. If parity still fails, send me the failing checks. This is no approval of any stop.
