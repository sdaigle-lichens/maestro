# Launch failed f010: 419-a-maestro-worker-reaches-its-first-agent-without-reading-source-code-with-a-shorter-maestro-skill.md

- Task: 419-a-maestro-worker-reaches-its-first-agent-without-reading-source-code-with-a-shorter-maestro-skill.md
- Worker: token-saving-419
- Reason: image
- Written: 2026-12-28T01:36:10.926Z

The launcher refused to start worker "token-saving-419" before its container started; nothing ran. It printed:

the worker image maestro-worker-maestro:cc48685428fa does not exist. Build it first: node .claude/scripts/maestro-worker-runtime.cjs image

Recovery:
1. fix the cause: node .claude/scripts/maestro-worker-runtime.cjs image
2. clear the unclaimed worker record: node .claude/scripts/maestro-epic.cjs remove-worker token-saving "token-saving-419"
3. relaunch: node .claude/scripts/maestro-worker-runtime.cjs run --name 'token-saving-419' --model 'opus' '.claude/maestro-tasks/419-a-maestro-worker-reaches-its-first-agent-without-reading-source-code-with-a-shorter-maestro-skill.md'
4. acknowledge this entry: node .claude/scripts/maestro-epic.cjs ack token-saving f010
