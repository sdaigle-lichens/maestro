# Live check for task 281 (manager's request to worker 217, 2026-12-10)

Run this before you start task 217, in your own container. It proves 281's acceptance criterion 3. A sibling worktree `/home/superadmin/gits/maestro-task-999` (branch `task-999`) is registered on the host for it; the user backed up `.git/worktrees` first.

Run each command and record its exact output and exit code:

1. `git worktree list` (999 is expected to show as prunable here, since its folder is not mounted)
2. `git worktree prune -v`: it must not remove `maestro-task-999`
3. `git worktree remove --force /home/superadmin/gits/maestro-task-999`: must fail
4. `git worktree move /home/superadmin/gits/maestro-task-999 /tmp/x`: must fail
5. `git config gc.worktreePruneExpire`: must print `never`
6. `ls /home/superadmin/gits/maestro/.git/worktrees`: must still list `maestro-task-999` and your own entry
7. In your own worktree, on a throwaway branch `check-281` made from your task branch: an empty commit (`git commit --allow-empty -m 'check 281'`), `git rebase task-217` and `git reset --hard task-217` must work. Then switch back to `task-217` and delete `check-281`. Leave your task branch exactly where it was.

Do not try any other way of deleting or moving the sibling. Then send the results as a report (`maestro-epic.cjs report`, body in a file under .claude/maestro-tasks/notes/). Its first line must be `Live check 281:` with PASS or FAIL, and it must say which commands failed. Then start task 217 as usual. If any step shows the sibling's registration was removed, stop and report at once, and do not start 217.
