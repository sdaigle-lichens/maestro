# Launch failed f011: 421-the-stale-plugin-refresh-test-passes-inside-claude-code-s-sandbox.md

- Task: 421-the-stale-plugin-refresh-test-passes-inside-claude-code-s-sandbox.md
- Worker: token-saving-421
- Reason: setup
- Written: 2026-12-28T13:42:03.016Z

The launcher refused to start worker "token-saving-421" before its container started; nothing ran. It printed:

could not create the task worktree /Users/samuel-d/Documents/gits/maestro-task-421 (exit 0); the worker was not started, because its container must not get a writable .git/worktrees

Recovery:
1. fix the cause the message above names
2. clear the unclaimed worker record: node .claude/scripts/maestro-epic.cjs remove-worker token-saving "token-saving-421"
3. relaunch: node .claude/scripts/maestro-worker-runtime.cjs run --name 'token-saving-421' --model 'opus' '.claude/maestro-tasks/421-the-stale-plugin-refresh-test-passes-inside-claude-code-s-sandbox.md'
4. acknowledge this entry: node .claude/scripts/maestro-epic.cjs ack token-saving f011
