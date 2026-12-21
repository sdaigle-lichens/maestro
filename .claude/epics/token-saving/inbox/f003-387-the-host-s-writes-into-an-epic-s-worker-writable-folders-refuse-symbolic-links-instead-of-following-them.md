# Launch failed f003: 387-the-host-s-writes-into-an-epic-s-worker-writable-folders-refuse-symbolic-links-instead-of-following-them.md

- Task: 387-the-host-s-writes-into-an-epic-s-worker-writable-folders-refuse-symbolic-links-instead-of-following-them.md
- Worker: token-saving-387
- Reason: image
- Written: 2026-12-21T19:58:47.589Z

The launcher refused to start worker "token-saving-387" before its container started; nothing ran. It printed:

the worker image maestro-worker-maestro:55f7fa18c7c3 does not exist. Build it first: node /home/superadmin/.claude/plugins/cache/maestro/maestro/0.16.145/scripts/maestro-worker-runtime.cjs --project /home/superadmin/gits/maestro image

Recovery:
1. fix the cause: node /home/superadmin/.claude/plugins/cache/maestro/maestro/0.16.145/scripts/maestro-worker-runtime.cjs --project /home/superadmin/gits/maestro image
2. clear the unclaimed worker record: node .claude/scripts/maestro-epic.cjs remove-worker token-saving "token-saving-387"
3. relaunch: node .claude/scripts/maestro-worker-runtime.cjs run --name 'token-saving-387' --model 'opus' '.claude/maestro-tasks/387-the-host-s-writes-into-an-epic-s-worker-writable-folders-refuse-symbolic-links-instead-of-following-them.md'
4. acknowledge this entry: node .claude/scripts/maestro-epic.cjs ack token-saving f003
