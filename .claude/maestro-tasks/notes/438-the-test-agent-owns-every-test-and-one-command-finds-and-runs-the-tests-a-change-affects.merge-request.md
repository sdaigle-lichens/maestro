# Merge request: task-438 into the default branch

- Commit: 75b5c3bceb102bec2fbb6549618046b3a1561f52 (contains dc50acac; the handed commit merged as already up to date)
- Full verification: tested ran pnpm verify on 75b5c3bc: VERIFY PASSED, recorded GREEN. Log: /Users/samuel-d/Documents/gits/maestro/.claude/logs/verify-20261229T173935.log
- full verification green on it

## Host-run files changed (need the user's answer for this commit)
- .claude/agents/test.md
- .claude/skills: maestro, maestro-review-checklist, task-queue landing, maestro-architecture handoff-contract
- .claude/rules: use-just-commands, auto-lint-format
- .claude/scripts/lib: 3 generated files
- .claude/maestro.json and .claude/agent-forks.json (version only)
- .claude/handoffs copies
- apps/maestro/.claude rule and skill
- Plugin source

## Version rule
The plugins/maestro plugin.json is bumped one patch to 0.16.185. Check that it is above the default branch's version at merge time.
