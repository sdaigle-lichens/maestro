# 358 — refresh:runtime needed on the host

Task 358's plugin changes are final and reviewed (reviewer SUCCESS; scribe is only updating docs). The .claude/scripts mirrors are read-only in this container, so please ask the user to run on the HOST, exactly:

! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-358 refresh:runtime

What I need decided: confirmation that it ran (and its output if it failed).
If unanswered: I wait before the commit stop; parity.test.ts stays red only on the three stale mirrors (lib/maestro-session.cjs, maestro-inject-agent-context.cjs, maestro-channel-write-guard.cjs).
Once it has run I re-run the parity test and the affected tests, then send the commit request.
