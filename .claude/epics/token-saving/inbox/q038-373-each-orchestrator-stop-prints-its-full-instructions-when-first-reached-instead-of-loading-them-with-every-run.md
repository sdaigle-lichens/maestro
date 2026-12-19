# Question q038: 373-each-orchestrator-stop-prints-its-full-instructions-when-first-reached-instead-of-loading-them-with-every-run.md

- Task: 373-each-orchestrator-stop-prints-its-full-instructions-when-first-reached-instead-of-loading-them-with-every-run.md
- Question file: /tmp/claude-501/373-refresh-request.md
- Written: 2026-12-19T18:35:36.249Z
- From session: token-saving-373

Task 373 needs a runtime refresh on the HOST before its commit stop (the container's .claude/scripts and settings are read-only by design).

Please ask the user to run exactly this in a host session:

! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-373 refresh:runtime

Why: the change adds lib/maestro-stop-instructions.cjs and updates maestro-task-status.cjs, maestro-epic.cjs, lib/maestro-session.cjs and lib/maestro-epic.cjs; their .claude/scripts mirrors are stale, so parity.test.ts fails only for that reason.
If unanswered I would wait; I will not commit before it has run. Once you confirm it ran, I re-run the parity test and the affected tests, then send the commit request.
