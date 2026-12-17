# Question q063: 326-the-epic-manager-sends-any-manager-message-to-a-docker-worker-with-one-epic-command-so-the-approval-guard-never-stops-its-reply-and-the-user-never-has-to-type-it.md

- Task: 326-the-epic-manager-sends-any-manager-message-to-a-docker-worker-with-one-epic-command-so-the-approval-guard-never-stops-its-reply-and-the-user-never-has-to-type-it.md
- Question file: .claude/maestro-tasks/notes/326-question-refresh-runtime.md
- Written: 2026-12-17T16:43:39.965Z
- From session: containerized-workers-326

# Task 326: host refresh needed (one time)

Task 326's plugin change is complete: @backend, the manager review, @test, @reviewer and @scribe have all passed. The `.claude/scripts` mirrors of maestro-epic.cjs (the script and lib/maestro-epic.cjs) are stale, and this container cannot write them.

**Please have the user run this once on the host:**

`! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-326 refresh:runtime`

Once you tell me it ran, I will re-run the parity test and the tests the change affects. The commit request (with that result) and the merge turn come after that; as you said in q062, the merge turn waits for the guard-once-321 follow-up task to merge.
