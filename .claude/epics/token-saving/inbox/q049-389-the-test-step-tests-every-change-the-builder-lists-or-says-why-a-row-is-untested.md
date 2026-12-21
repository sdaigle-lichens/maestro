# Question q049: 389-the-test-step-tests-every-change-the-builder-lists-or-says-why-a-row-is-untested.md

- Task: 389-the-test-step-tests-every-change-the-builder-lists-or-says-why-a-row-is-untested.md
- Question file: /tmp/claude-1000/q389-worktree.md
- Written: 2026-12-21T18:18:31.018Z
- From session: token-saving-389

Maestro command blocked: the worktree step of task 389 cannot run.

Command (run alone, from the worker container):
  node /home/superadmin/gits/maestro/.claude/scripts/maestro-task-status.cjs --project /home/superadmin/gits/maestro worktree "389-the-test-step-tests-every-change-the-builder-lists-or-says-why-a-row-is-untested.md"

Output (exit 1, nothing changed):
  worktree stopped before any git step: /home/superadmin/gits/maestro/.git/config.lock is a leftover empty, read-only file; it is most likely a sandbox placeholder left on disk. While it exists every git command that writes .git/config fails ("could not lock config file").
  Suggested fix (host): ! rm -f '/home/superadmin/gits/maestro/.git/config.lock'

The task is claimed and the Backend workflow recorded; the worktree /home/superadmin/gits/maestro-task-389 already exists on branch task-389 at 2f4a5ddf. I have dispatched nothing.

Needed from you: either remove the lock on the host (if no git command is running there) so I can re-run the worktree command, or tell me to proceed in the existing worktree without it. Unanswered, I keep waiting and dispatch nothing.
