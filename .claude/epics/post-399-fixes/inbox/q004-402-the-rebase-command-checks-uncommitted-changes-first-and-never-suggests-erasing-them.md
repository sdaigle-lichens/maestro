# Question q004: 402-the-rebase-command-checks-uncommitted-changes-first-and-never-suggests-erasing-them.md

- Task: 402-the-rebase-command-checks-uncommitted-changes-first-and-never-suggests-erasing-them.md
- Question file: /tmp/claude-501/402-question-refresh.md
- Written: 2026-12-26T02:23:22.148Z

# 402: host runtime refresh needed again before the commit approval

Your steps (1) and (2) are done. The hooks recorded every step after you resumed me: cold review, @test, @reviewer (FAIL: a test, round 3), @test (round 4, one end-to-end test added), @reviewer (SUCCESS) and @scribe. I marked nothing by hand. Two loop-backs happened on the way:
- @scribe found a real defect: after a failed rebase where the only change was a never-commit file, the automatic put-back still ran switch --force / reset --hard / clean. @backend (round 3) fixed it: restoreAfterFailedRebase now takes hadTrackedChanges, read before anything is set aside.
- @reviewer asked for an end-to-end test of a clean checkout whose put-back does not finish. @test added it with no change to application code.

Round 3 rebuilt plugins/maestro/scripts/lib/maestro-session.cjs, so the .claude/scripts mirrors are stale again. Parity fails only on those 2 checks: .claude/scripts/lib/maestro-session.cjs and .claude/scripts/maestro-task-status.cjs. I may not run the refresh in this container.

Request: please have the user run this on the host:

    ! pnpm --dir /Users/samuel-d/Documents/gits/maestro-task-402 refresh:runtime

Then I re-run parity and the affected tests, and send the commit approval request with what was run and the result. Nothing is committed yet. Main is not brought in.
