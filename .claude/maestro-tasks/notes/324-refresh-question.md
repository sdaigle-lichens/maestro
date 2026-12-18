Task 324 plugin changes are complete (backend, test, reviewer, scribe all success; plugin 0.16.99 -> 0.16.100, libs regenerated). The .claude/scripts mirrors and the rendered .claude/skills/maestro/SKILL.md STEPS are read-only in this container.

Please have the user run on the HOST, exactly:

! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-324 refresh:runtime

and reply once it has run. Until then 4 tests fail only on stale mirrors (orchestrator-template-commands STEPS region, 3 parity checks); after it I re-run the parity test and the affected tests, then send the commit approval request.
