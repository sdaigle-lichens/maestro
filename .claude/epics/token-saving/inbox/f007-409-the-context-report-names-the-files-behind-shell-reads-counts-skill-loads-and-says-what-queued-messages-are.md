# Launch failed f007: 409-the-context-report-names-the-files-behind-shell-reads-counts-skill-loads-and-says-what-queued-messages-are.md

- Task: 409-the-context-report-names-the-files-behind-shell-reads-counts-skill-loads-and-says-what-queued-messages-are.md
- Worker: token-saving-409
- Reason: setup
- Written: 2026-12-26T15:02:18.366Z

The launcher refused to start worker "token-saving-409" before its container started; nothing ran. It printed:

could not create the task worktree /Users/samuel-d/Documents/gits/maestro-task-409 (exit 0); the worker was not started, because its container must not get a writable .git/worktrees

Recovery:
1. fix the cause the message above names
2. clear the unclaimed worker record: node .claude/scripts/maestro-epic.cjs remove-worker token-saving "token-saving-409"
3. relaunch: node .claude/scripts/maestro-worker-runtime.cjs run --name 'token-saving-409' --model 'opus' '.claude/maestro-tasks/409-the-context-report-names-the-files-behind-shell-reads-counts-skill-loads-and-says-what-queued-messages-are.md'
4. acknowledge this entry: node .claude/scripts/maestro-epic.cjs ack token-saving f007
