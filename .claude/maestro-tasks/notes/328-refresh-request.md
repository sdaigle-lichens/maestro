# Task 328: host refresh request

The plugin changes for task 328 are complete: approval-guard.ts, the rebuilt plugins/maestro/scripts/lib/maestro-epic.cjs, and plugin.json 0.16.103. @reviewer has passed them.

Please have the user run this once on the HOST:

! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-328 refresh:runtime

Until then the parity test fails on the stale .claude/scripts/lib/maestro-epic.cjs mirror; nothing else is red. Once it has run, I will re-run the parity test and the affected tests, then send the commit request.
