# Launch failed f001: 407-the-pinned-git-guard-knows-every-shell-maestro-knows-and-the-docker-worker-marker-is-read-one-way.md

- Task: 407-the-pinned-git-guard-knows-every-shell-maestro-knows-and-the-docker-worker-marker-is-read-one-way.md
- Worker: post-399-fixes-407
- Reason: setup
- Written: 2026-12-26T03:02:05.192Z

The launcher refused to start worker "post-399-fixes-407" before its container started; nothing ran. It printed:

could not create the task worktree /Users/samuel-d/Documents/gits/maestro-task-407 (exit 0); the worker was not started, because its container must not get a writable .git/worktrees

Recovery:
1. fix the cause the message above names
2. clear the unclaimed worker record: node .claude/scripts/maestro-epic.cjs remove-worker post-399-fixes "post-399-fixes-407"
3. relaunch: node .claude/scripts/maestro-worker-runtime.cjs run --name 'post-399-fixes-407' --model 'opus' '.claude/maestro-tasks/407-the-pinned-git-guard-knows-every-shell-maestro-knows-and-the-docker-worker-marker-is-read-one-way.md'
4. acknowledge this entry: node .claude/scripts/maestro-epic.cjs ack post-399-fixes f001
