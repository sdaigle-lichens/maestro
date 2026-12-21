# Launch failed f002: 380-options-note-a-docker-worker-s-host-refresh-runtime-without-the-user-s-command.md

- Task: 380-options-note-a-docker-worker-s-host-refresh-runtime-without-the-user-s-command.md
- Worker: token-saving-380
- Reason: image
- Written: 2026-12-21T16:08:40.376Z

The launcher refused to start worker "token-saving-380" before its container started; nothing ran. It printed:

the worker image maestro-worker-maestro:d478c8add528 does not exist. Build it first: node .claude/scripts/maestro-worker-runtime.cjs image. This project's older image maestro-worker-maestro:9f7907543c2e was built from different inputs, so a rebuild is expected. Inputs that changed since then: plugins: -maestro@maestro@0.16.141 +maestro@maestro@0.16.143

Recovery:
1. fix the cause: node .claude/scripts/maestro-worker-runtime.cjs image
2. clear the unclaimed worker record: node .claude/scripts/maestro-epic.cjs remove-worker token-saving "token-saving-380"
3. relaunch: node .claude/scripts/maestro-worker-runtime.cjs run --name 'token-saving-380' --resume --model 'opus' '.claude/maestro-tasks/380-options-note-a-docker-worker-s-host-refresh-runtime-without-the-user-s-command.md'
4. acknowledge this entry: node .claude/scripts/maestro-epic.cjs ack token-saving f002
