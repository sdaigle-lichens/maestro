# 348: host refresh:runtime needed before the commit stop

348's plugin changes are complete (all workflow steps done, task marked done, nothing committed yet). This container can't write .claude/scripts or .claude/settings.json, so please have the user run this on the host, in the task worktree:

! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-348 refresh:runtime

Once it has run, I re-run the parity test and the affected tests, then send the commit request.

If unanswered: I keep waiting and send no commit request. Parity stays red only because the refresh hasn't run.
