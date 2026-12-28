# Launch failed f001: 424-commits-are-scanned-for-secrets-by-a-git-hook-and-verification-checks-the-plugin-version-bump.md

- Task: 424-commits-are-scanned-for-secrets-by-a-git-hook-and-verification-checks-the-plugin-version-bump.md
- Worker: task-424
- Reason: setup
- Written: 2026-12-28T16:33:55.565Z

The launcher refused to start worker "task-424" before its container started; nothing ran. It printed:

could not create the task worktree /Users/samuel-d/Documents/gits/maestro-task-424 (exit 0); the worker was not started, because its container must not get a writable .git/worktrees

Recovery:
1. fix the cause the message above names
2. clear the unclaimed worker record: node .claude/scripts/maestro-epic.cjs remove-worker task:424 "task-424"
3. relaunch: node .claude/scripts/maestro-worker-runtime.cjs run --name 'task-424' --model 'opus' '.claude/maestro-tasks/424-commits-are-scanned-for-secrets-by-a-git-hook-and-verification-checks-the-plugin-version-bump.md'
4. acknowledge this entry: node .claude/scripts/maestro-epic.cjs ack task:424 f001
