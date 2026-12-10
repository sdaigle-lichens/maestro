# Question q024: 281-a-docker-worker-cannot-delete-or-move-another-worktree-s-git-registration.md

- Task: 281-a-docker-worker-cannot-delete-or-move-another-worktree-s-git-registration.md
- Question file: .claude/maestro-tasks/notes/281-q-done-stale.md
- Written: 2026-12-10T18:50:09.927Z
- From session: containerized-workers-281

# 281: `done` refused, the task file is out of date in my container

All plan steps are done and `just verify` passes in /home/superadmin/gits/maestro-task-281 (parity.test.ts and worktree-merge.test.ts pass after the user's refresh:runtime). `maestro-task-status.cjs done` refused: the task file changed on the host after my container started (your "Manager answers" additions), so my copy is stale. Nothing was written.

Please either run `done` for task 281 on the host, or tell me to stop so the worker is restarted with --resume. Then I send the post-mortem, the done report (with the owed live check commands) and the commit request.
