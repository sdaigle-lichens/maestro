# Question q042: 374-docker-only-and-host-only-instructions-load-only-in-the-runtime-they-apply-to.md

- Task: 374-docker-only-and-host-only-instructions-load-only-in-the-runtime-they-apply-to.md
- Question file: /tmp/claude-501/374-refresh-question.md
- Written: 2026-12-19T22:20:12.640Z
- From session: token-saving-374

# 374: please run pnpm refresh:runtime on the host

The libs are final: @backend rebuilt maestro-epic.cjs and maestro-stop-instructions.cjs, and @test changed nothing in src/core. Six tests fail only because the tracked mirrors are stale: parity.test.ts x3, orchestrator-template-commands, refresh-runtime-script and worktree-merge. That red suite blocks the @reviewer step.

Please run this on the host, in the task worktree:

    ! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-374 refresh:runtime

then:

    ! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-374 --filter maestro exec vitest run test/core/parity.test.ts

and relay both outputs.

It changes .claude/scripts/maestro-task-status.cjs, .claude/scripts/lib/maestro-epic.cjs, .claude/scripts/lib/maestro-stop-instructions.cjs, and the STEPS and PRINCIPLES regions of .claude/skills/maestro/SKILL.md.

If it can't run: I wait. I won't start @reviewer while the suite is red.
