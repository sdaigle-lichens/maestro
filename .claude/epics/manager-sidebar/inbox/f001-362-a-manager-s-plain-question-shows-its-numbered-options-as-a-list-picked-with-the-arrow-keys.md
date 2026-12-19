# Launch failed f001: 362-a-manager-s-plain-question-shows-its-numbered-options-as-a-list-picked-with-the-arrow-keys.md

- Task: 362-a-manager-s-plain-question-shows-its-numbered-options-as-a-list-picked-with-the-arrow-keys.md
- Worker: manager-sidebar-362
- Reason: setup
- Written: 2026-12-19T01:07:58.640Z

The launcher refused to start worker "manager-sidebar-362" before its container started; nothing ran. It printed:

could not create the task worktree /Users/samueldaigle/Documents/gits/maestro-task-362 (exit 0); the worker was not started, because its container must not get a writable .git/worktrees

Recovery:
1. fix the cause the message above names
2. clear the unclaimed worker record: node .claude/scripts/maestro-epic.cjs remove-worker manager-sidebar "manager-sidebar-362"
3. relaunch: node .claude/scripts/maestro-worker-runtime.cjs run --name 'manager-sidebar-362' --model 'opus' '.claude/maestro-tasks/362-a-manager-s-plain-question-shows-its-numbered-options-as-a-list-picked-with-the-arrow-keys.md'
4. acknowledge this entry: node .claude/scripts/maestro-epic.cjs ack manager-sidebar f001
