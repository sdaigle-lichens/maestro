# Launch failed f001: 427-a-script-that-only-writes-a-file-is-not-refused-as-a-commit-by-the-landing-gate.md

- Task: 427-a-script-that-only-writes-a-file-is-not-refused-as-a-commit-by-the-landing-gate.md
- Worker: task-427
- Reason: image
- Written: 2026-12-29T13:36:34.130Z

The launcher refused to start worker "task-427" before its container started; nothing ran. It printed:

the worker image maestro-worker-maestro:abd2f8c302b2 does not exist. Build it first: node /Users/samuel-d/.claude/plugins/cache/maestro/maestro/0.16.181/scripts/maestro-worker-runtime.cjs --project /Users/samuel-d/Documents/gits/maestro image. This project's older image maestro-worker-maestro:aab2978c8a8b was built from different inputs, so a rebuild is expected. Inputs that changed since then: plugins: -maestro@maestro@0.16.180 +maestro@maestro@0.16.181

Recovery:
1. fix the cause: node /Users/samuel-d/.claude/plugins/cache/maestro/maestro/0.16.181/scripts/maestro-worker-runtime.cjs --project /Users/samuel-d/Documents/gits/maestro image
2. clear the unclaimed worker record: node .claude/scripts/maestro-epic.cjs remove-worker task:427 "task-427"
3. relaunch: node .claude/scripts/maestro-worker-runtime.cjs run --name 'task-427' --resume '.claude/maestro-tasks/427-a-script-that-only-writes-a-file-is-not-refused-as-a-commit-by-the-landing-gate.md'
4. acknowledge this entry: node .claude/scripts/maestro-epic.cjs ack task:427 f001
