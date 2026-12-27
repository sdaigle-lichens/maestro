# 402 — host refresh needed before the commit request

Task 402 is done (all plan steps finished, `done` ran); the work is uncommitted in the worktree
/Users/samuel-d/Documents/gits/maestro-task-402 (branch task-402). It changes plugin-entries code, so the
`.claude/scripts` mirrors are stale and the parity test fails on them (2 checks; expected).

**Needed:** please have the user run, on the host, exactly:

    ! pnpm --dir /Users/samuel-d/Documents/gits/maestro-task-402 refresh:runtime

then reply that it ran. I will then re-run the parity test and the affected tests, and request the
commit approval.

**If not answered otherwise I assume:** nothing else is needed before the commit request.
