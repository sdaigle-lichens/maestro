# 342: host refresh needed before the commit stop

Task 342's plugin changes are complete (reviewed SUCCESS). The container cannot write .claude/scripts or the rendered orchestrator, so please have the user run on the HOST, exactly:

! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-342 refresh:runtime

Then answer "ran" (or paste any error). After it I re-run the parity test and the affected tests, then send the commit approval request. If unanswered I keep waiting; I will not commit with stale mirrors.
