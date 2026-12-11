# Question q029: 218-a-host-epic-worker-can-commit-on-its-task-branch-under-the-linux-sandbox.md

- Task: 218-a-host-epic-worker-can-commit-on-its-task-branch-under-the-linux-sandbox.md
- Question file: .claude/maestro-tasks/notes/218-config-lock-question.md
- Written: 2026-12-10T23:14:57.099Z
- From session: containerized-workers-218

Blocked at Step 2 for task 218: `maestro-task-status.cjs worktree` stopped before any git step. /home/superadmin/gits/maestro/.git/config.lock is a leftover empty, read-only file (likely a sandbox placeholder). While it exists every git command that writes .git/config fails ("could not lock config file"). Nothing was changed; the command did not delete it.

Needed from the host: if no git command is running, run `rm -f '/home/superadmin/gits/maestro/.git/config.lock'` on the host.
I will re-run `worktree` once you tell me it is removed. Task 218 is already recorded (workflow Backend) and claimed.
