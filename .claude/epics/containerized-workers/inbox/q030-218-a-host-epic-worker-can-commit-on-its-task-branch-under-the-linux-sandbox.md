# Question q030: 218-a-host-epic-worker-can-commit-on-its-task-branch-under-the-linux-sandbox.md

- Task: 218-a-host-epic-worker-can-commit-on-its-task-branch-under-the-linux-sandbox.md
- Question file: .claude/maestro-tasks/notes/218-config-lock-question-2.md
- Written: 2026-12-10T23:23:28.211Z
- From session: containerized-workers-218

Follow-up to q029: after your note that the host removed .git/config.lock, I re-ran `maestro-task-status.cjs worktree` for task 218. It still stops on the same message: /home/superadmin/gits/maestro/.git/config.lock is visible in this container as an empty read-only file. Nothing changed, I did not delete it, and I have not retried.

Either the file is back on the host (a sandbox placeholder can be recreated), or this container's view of the main checkout is stale. Please check on the host: ls -l /home/superadmin/gits/maestro/.git/config.lock. If it exists, remove it again; if it is gone, the worker needs a restart with --resume so the container sees the current state.
Also: answer-check still says q029 is waiting (your note says the answer is recorded only after my merge request, which I cannot make before the worktree exists). Please record the answer to q029 so I can continue.
