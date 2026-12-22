# Launch failed f005: 398-a-covered-docker-worker-s-step-1-questions-reach-its-manager-before-the-task-is-claimed.md

- Task: 398-a-covered-docker-worker-s-step-1-questions-reach-its-manager-before-the-task-is-claimed.md
- Worker: token-saving-398
- Reason: setup
- Written: 2026-12-22T17:04:57.559Z

The launcher refused to start worker "token-saving-398" before its container started; nothing ran. It printed:

could not create the task worktree /Users/samueldaigle/Documents/gits/maestro-task-398 (exit 0); the worker was not started, because its container must not get a writable .git/worktrees

Recovery:
1. fix the cause the message above names
2. clear the unclaimed worker record: node .claude/scripts/maestro-epic.cjs remove-worker token-saving "token-saving-398"
3. relaunch: node .claude/scripts/maestro-worker-runtime.cjs run --name 'token-saving-398' --model 'opus' '.claude/maestro-tasks/398-a-covered-docker-worker-s-step-1-questions-reach-its-manager-before-the-task-is-claimed.md'
4. acknowledge this entry: node .claude/scripts/maestro-epic.cjs ack token-saving f005
