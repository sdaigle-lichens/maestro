# Launch failed f009: 411-evaluation-are-approval-requests-with-facts-computed-by-a-script-worth-building-as-a-safety-fix.md

- Task: 411-evaluation-are-approval-requests-with-facts-computed-by-a-script-worth-building-as-a-safety-fix.md
- Worker: token-saving-411
- Reason: image
- Written: 2026-12-27T11:23:00.041Z

The launcher refused to start worker "token-saving-411" before its container started; nothing ran. It printed:

the worker image maestro-worker-maestro:159e0e4617ac does not exist. Build it first: node /Users/samuel-d/.claude/plugins/cache/maestro/maestro/0.16.163/scripts/maestro-worker-runtime.cjs --project /Users/samuel-d/Documents/gits/maestro image. This project's older image maestro-worker-maestro:5d3961f46d1c was built from different inputs, so a rebuild is expected. Inputs that changed since then: plugins: -maestro@maestro@0.16.162 +maestro@maestro@0.16.163

Recovery:
1. fix the cause: node /Users/samuel-d/.claude/plugins/cache/maestro/maestro/0.16.163/scripts/maestro-worker-runtime.cjs --project /Users/samuel-d/Documents/gits/maestro image
2. clear the unclaimed worker record: node .claude/scripts/maestro-epic.cjs remove-worker token-saving "token-saving-411"
3. relaunch: node .claude/scripts/maestro-worker-runtime.cjs run --name 'token-saving-411' --resume '.claude/maestro-tasks/411-evaluation-are-approval-requests-with-facts-computed-by-a-script-worth-building-as-a-safety-fix.md'
4. acknowledge this entry: node .claude/scripts/maestro-epic.cjs ack token-saving f009
