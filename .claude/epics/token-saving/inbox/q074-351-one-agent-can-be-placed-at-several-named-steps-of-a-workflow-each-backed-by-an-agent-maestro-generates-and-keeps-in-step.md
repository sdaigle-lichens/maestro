# Question q074: 351-one-agent-can-be-placed-at-several-named-steps-of-a-workflow-each-backed-by-an-agent-maestro-generates-and-keeps-in-step.md

- Task: 351-one-agent-can-be-placed-at-several-named-steps-of-a-workflow-each-backed-by-an-agent-maestro-generates-and-keeps-in-step.md
- Question file: .claude/maestro-tasks/notes/351-refresh-runtime.question.md
- Written: 2026-12-24T16:41:15.172Z

# 351: pnpm refresh:runtime is needed before the @reviewer step

The code steps, the cold review (2 rounds) and @test are all done. The tests that cover this change pass: 230 passed, 5 skipped, typecheck green.

`test/core/parity.test.ts` is the one known failing test. It fails because the plugin libs and `.claude/scripts` mirrors (2 new: `maestro-generated-agents.cjs`, `maestro-agent-step-guard.cjs`) and the STEPS region have not been refreshed. A worker container must never run `pnpm refresh:runtime`, and a known failing test blocks the reviewer step.

**Need decided:** can the user run this on the HOST, in the task worktree?
`cd /Users/samuel-d/Documents/gits/maestro-task-351 && pnpm refresh:runtime`
Once it has run, I would re-run the parity test in the container and then dispatch @reviewer on a green parity test.

**Otherwise I would assume:** dispatch @reviewer now, with parity named as host-pending (stale mirrors, not a code defect), and leave the refresh to land-the-task step 5.
