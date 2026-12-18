# Question q065: 330-the-epic-manager-lands-and-cleans-up-a-merged-docker-worker-itself-so-the-user-is-asked-only-for-the-approvals-that-need-them.md

- Task: 330-the-epic-manager-lands-and-cleans-up-a-merged-docker-worker-itself-so-the-user-is-asked-only-for-the-approvals-that-need-them.md
- Question file: .claude/maestro-tasks/notes/330-refresh-runtime-question.md
- Written: 2026-12-17T18:21:04.485Z
- From session: containerized-workers-330

# Task 330: host step needed before the commit request

All of task 330's changes are done and reviewed: code, tests, plugin libs rebuilt, plugin 0.16.106, maestro-manager and workers-and-landing skills. The parity test fails only because this worktree's `.claude/scripts` mirrors are stale. A container cannot refresh them (task 258 keeps it the user's step).

Please have the user run this on the HOST, exactly:

    ! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-330 refresh:runtime

Then tell me it ran. I will re-run the parity test and the affected tests, then send the commit request with the result.

If not answered, I'd otherwise assume: nothing; I wait.
