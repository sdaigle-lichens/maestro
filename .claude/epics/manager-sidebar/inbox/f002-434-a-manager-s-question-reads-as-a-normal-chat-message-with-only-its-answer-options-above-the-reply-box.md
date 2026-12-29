# Launch failed f002: 434-a-manager-s-question-reads-as-a-normal-chat-message-with-only-its-answer-options-above-the-reply-box.md

- Task: 434-a-manager-s-question-reads-as-a-normal-chat-message-with-only-its-answer-options-above-the-reply-box.md
- Worker: manager-sidebar-434
- Reason: setup
- Written: 2026-12-29T14:32:19.885Z

The launcher refused to start worker "manager-sidebar-434" before its container started; nothing ran. It printed:

could not create the task worktree /Users/samuel-d/Documents/gits/maestro-task-434 (exit 0); the worker was not started, because its container must not get a writable .git/worktrees

Recovery:
1. fix the cause the message above names
2. clear the unclaimed worker record: node .claude/scripts/maestro-epic.cjs remove-worker manager-sidebar "manager-sidebar-434"
3. relaunch: node .claude/scripts/maestro-worker-runtime.cjs run --name 'manager-sidebar-434' --model 'opus' '.claude/maestro-tasks/434-a-manager-s-question-reads-as-a-normal-chat-message-with-only-its-answer-options-above-the-reply-box.md'
4. acknowledge this entry: node .claude/scripts/maestro-epic.cjs ack manager-sidebar f002
