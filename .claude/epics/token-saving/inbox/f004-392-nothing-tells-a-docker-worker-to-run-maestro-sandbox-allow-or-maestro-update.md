# Launch failed f004: 392-nothing-tells-a-docker-worker-to-run-maestro-sandbox-allow-or-maestro-update.md

- Task: 392-nothing-tells-a-docker-worker-to-run-maestro-sandbox-allow-or-maestro-update.md
- Worker: token-saving-392
- Reason: setup
- Written: 2026-12-22T15:31:21.847Z

The launcher refused to start worker "token-saving-392" before its container started; nothing ran. It printed:

could not create the task worktree /Users/samueldaigle/Documents/gits/maestro-task-392 (exit 0); the worker was not started, because its container must not get a writable .git/worktrees

Recovery:
1. fix the cause the message above names
2. clear the unclaimed worker record: node .claude/scripts/maestro-epic.cjs remove-worker token-saving "token-saving-392"
3. relaunch: node .claude/scripts/maestro-worker-runtime.cjs run --name 'token-saving-392' --model 'opus' '.claude/maestro-tasks/392-nothing-tells-a-docker-worker-to-run-maestro-sandbox-allow-or-maestro-update.md'
4. acknowledge this entry: node .claude/scripts/maestro-epic.cjs ack token-saving f004
