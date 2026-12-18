# Question q013: 348-after-each-hand-back-the-orchestrator-gets-its-next-action-from-code-instead-of-looking-it-up.md

- Task: 348-after-each-hand-back-the-orchestrator-gets-its-next-action-from-code-instead-of-looking-it-up.md
- Question file: .claude/maestro-tasks/notes/348-refresh-request.md
- Written: 2026-12-18T18:04:02.411Z
- From session: token-saving-348

# 348: host refresh:runtime needed before the commit stop

348's plugin changes are complete (all workflow steps done, task marked done, nothing committed yet). This container can't write .claude/scripts or .claude/settings.json, so please have the user run this on the host, in the task worktree:

! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-348 refresh:runtime

Once it has run, I re-run the parity test and the affected tests, then send the commit request.

If unanswered: I keep waiting and send no commit request. Parity stays red only because the refresh hasn't run.
