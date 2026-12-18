# Task 339: host refresh needed before the commit stop

Task 339's plugin changes are complete: the libs are rebuilt and plugin.json is at 0.16.108. Please ask the user to run this on the HOST:

! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-339 refresh:runtime

Why: `.claude/scripts` and `.claude/settings.json` are read-only in this container. The parity test fails only because those mirrors are stale.

Without it: I can't present a green parity result at the commit stop, and I'm waiting before asking for the commit approval.

Once it has run, I'll re-run the parity test and the affected tests, then send the commit request.
