# Merge request — task 415

Merge task-415 (0f987e83b6bcb0fc3d95340401f04cdcc8f66035) into the default branch.

- What it brings: the shorter writing rules for agents and the plain-language rule for the user (task 415), plugin 0.16.168.
- Base merged in: fbd14f39 (with plan reviewer and to-maestro-tasks at 0.16.167). The only conflicts were version stamps; plugin.json, .claude/maestro.json and .claude/agent-forks.json are now 0.16.168. The base's text is kept.
- Verified: `pnpm verify` on 0f987e83: VERIFY PASSED, recorded green (log: .claude/logs/verify-20261227T134622.log). full verification green on it.
- Needs your answer: the branch changes files the host runs (.claude/scripts, .claude/skills, .claude/maestro.json, .claude/agent-forks.json).
