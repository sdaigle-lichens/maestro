# Launch failed f006: 351-one-agent-can-be-placed-at-several-named-steps-of-a-workflow-each-backed-by-an-agent-maestro-generates-and-keeps-in-step.md

- Task: 351-one-agent-can-be-placed-at-several-named-steps-of-a-workflow-each-backed-by-an-agent-maestro-generates-and-keeps-in-step.md
- Worker: token-saving-351
- Reason: image
- Written: 2026-12-24T15:16:24.883Z

The launcher refused to start worker "token-saving-351" before its container started; nothing ran. It printed:

the worker image maestro-worker-maestro:de8677ce900b does not exist. Build it first: node .claude/scripts/maestro-worker-runtime.cjs image. This project's older image maestro-worker-maestro:e0b0004e0403 was built from different inputs, so a rebuild is expected. Inputs that changed since then: plugins: -maestro@maestro@0.16.150 +maestro@maestro@0.16.153

Recovery:
1. fix the cause: node .claude/scripts/maestro-worker-runtime.cjs image
2. clear the unclaimed worker record: node .claude/scripts/maestro-epic.cjs remove-worker token-saving "token-saving-351"
3. relaunch: node .claude/scripts/maestro-worker-runtime.cjs run --name 'token-saving-351' --model 'opus' '.claude/maestro-tasks/351-one-agent-can-be-placed-at-several-named-steps-of-a-workflow-each-backed-by-an-agent-maestro-generates-and-keeps-in-step.md'
4. acknowledge this entry: node .claude/scripts/maestro-epic.cjs ack token-saving f006
