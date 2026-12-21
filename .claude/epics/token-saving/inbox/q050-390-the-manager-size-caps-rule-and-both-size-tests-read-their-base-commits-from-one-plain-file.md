# Question q050: 390-the-manager-size-caps-rule-and-both-size-tests-read-their-base-commits-from-one-plain-file.md

- Task: 390-the-manager-size-caps-rule-and-both-size-tests-read-their-base-commits-from-one-plain-file.md
- Question file: /tmp/claude-1000/q390-worktree.md
- Written: 2026-12-21T18:18:41.844Z
- From session: token-saving-390

Blocked Maestro command (container sandbox), task 390:

  node /home/superadmin/gits/maestro/.claude/scripts/maestro-task-status.cjs --project /home/superadmin/gits/maestro worktree 390-the-manager-size-caps-rule-and-both-size-tests-read-their-base-commits-from-one-plain-file.md

It stopped before any git step: /home/superadmin/gits/maestro/.git/config.lock is a leftover empty, read-only file (likely a sandbox placeholder). Nothing was changed. Its suggested fix, for the host:

  ! rm -f '/home/superadmin/gits/maestro/.git/config.lock'

Needed decided: (a) remove the lock on the host so I can re-run worktree, or (b) proceed in my existing worktree /home/superadmin/gits/maestro-task-390 (branch task-390, clean) without the worktree adopt step.
If unanswered I wait; I dispatch nothing until the worktree step is settled.
