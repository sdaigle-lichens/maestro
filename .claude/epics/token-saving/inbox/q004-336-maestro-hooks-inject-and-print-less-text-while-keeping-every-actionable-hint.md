# Question q004: 336-maestro-hooks-inject-and-print-less-text-while-keeping-every-actionable-hint.md

- Task: 336-maestro-hooks-inject-and-print-less-text-while-keeping-every-actionable-hint.md
- Question file: .claude/maestro-tasks/notes/336-refresh-runtime-question.md
- Written: 2026-12-17T22:34:34.612Z
- From session: token-saving-336

# Task 336: host refresh needed before the commit stop

All success-path steps (@backend, manager review, @test, @reviewer, @scribe) passed. The plugin change is complete.

Please ask the user to run on the HOST, exactly:

! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-336 refresh:runtime

Why: .claude/scripts is read-only in this container; parity.test.ts fails only on the two .claude/scripts mirror tests (six stale copies) until the refresh runs. Afterwards I re-run the parity test and the affected tests, then send the commit request.

Reply once it has run (or with its output if it failed).
