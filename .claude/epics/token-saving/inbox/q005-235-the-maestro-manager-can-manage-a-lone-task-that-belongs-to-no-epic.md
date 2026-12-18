# Question q005: 235-the-maestro-manager-can-manage-a-lone-task-that-belongs-to-no-epic.md

- Task: 235-the-maestro-manager-can-manage-a-lone-task-that-belongs-to-no-epic.md
- Question file: .claude/maestro-tasks/notes/235-refresh-runtime-request.md
- Written: 2026-12-18T00:22:17.961Z
- From session: token-saving-235

# Task 235: host refresh needed before the commit stop

The plugin changes for task 235 are complete: the regenerated libs, maestro-approval-guard.js, maestro-install.js, maestro-task-status.cjs, maestro-epic.cjs, maestro-epic-channel.cjs and maestro-worker-runtime.cjs. The container cannot write `.claude/scripts` or `.claude/settings.json`, so please have the user run this on the HOST, exactly:

    ! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-235 refresh:runtime

Until it runs, `parity.test.ts` and the mirror copy check in `worktree-merge.test.ts` fail on the stale mirrors, which is expected. Once you tell me it has run, I re-run the parity test and the affected tests, then send the commit request.

What I would otherwise assume: nothing; I wait for it before the commit stop.
