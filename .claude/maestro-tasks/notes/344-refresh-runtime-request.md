# Task 344: host refresh needed before the commit stop

Task 344's plugin changes are complete and reviewed (uncommitted on task-344). The container cannot write .claude/scripts or .claude/settings.json, so please have the user run on the HOST:

! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-344 refresh:runtime

Reply when it has run (or paste its output). I will then re-run the parity test and the affected tests, and only then send the commit request.

If unanswered I wait; I will not commit with stale mirrors (parity.test.ts red for that reason only).
