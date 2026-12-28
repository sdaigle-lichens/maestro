# Launch failed f001: 426-every-maestro-run-works-in-its-own-worktree-and-the-printed-worktree-command-names-its-session.md

- Task: 426-every-maestro-run-works-in-its-own-worktree-and-the-printed-worktree-command-names-its-session.md
- Worker: task-426
- Reason: setup
- Written: 2026-12-28T16:35:53.309Z

The launcher refused to start worker "task-426" before its container started; nothing ran. It printed:

could not create the task worktree /Users/samuel-d/Documents/gits/maestro-task-426 (exit 0); the worker was not started, because its container must not get a writable .git/worktrees

Recovery:
1. fix the cause the message above names
2. clear the unclaimed worker record: node .claude/scripts/maestro-epic.cjs remove-worker task:426 "task-426"
3. relaunch: node .claude/scripts/maestro-worker-runtime.cjs run --name 'task-426' --model 'opus' '.claude/maestro-tasks/426-every-maestro-run-works-in-its-own-worktree-and-the-printed-worktree-command-names-its-session.md'
4. acknowledge this entry: node .claude/scripts/maestro-epic.cjs ack task:426 f001
