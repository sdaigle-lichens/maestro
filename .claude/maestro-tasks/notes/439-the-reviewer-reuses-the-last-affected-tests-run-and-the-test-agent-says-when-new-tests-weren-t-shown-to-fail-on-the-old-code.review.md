# 439 manager review, round 1

## Goal
Part 1 (this repo only): the reviewer cites one complete, passing affected-tests run on the tree under review instead of rerunning it or the full suite. Part 2 (published): the test agent says in its reply, in one line, when new tests were not shown to fail on the old code.

## Deviations
None from the ticket. Generated copies (.claude/maestro.json, .claude/agent-forks.json) are not refreshed yet: `pnpm refresh:runtime` must run on the host (containerized worker), at the landing.

## Decisions
- The just-commands rule (main session) says: when the code changed after the test agent's run, or that run failed or was INCOMPLETE, rerun the recipe once on the final code before the review and give the reviewer the command, the result and the commit. A complete, passing run on the tree under review counts, whoever ran it, and is not repeated. A failed, INCOMPLETE or older run never counts.
- Review checklist item 5 says the same.
- Both test agents (the published one and this project's copy) get the one-line note: count and reason, new tests only, no extra run, names no command. The detail stays in negative_control.
- Plugin version 0.16.186 (patch).

## Touches
.claude/rules/use-just-commands.md, .claude/skills/maestro-review-checklist/SKILL.md, plugins/maestro/agents/test.md, .claude/agents/test.md, plugins/maestro/.claude-plugin/plugin.json. Next: a wording test (@test step).

## Sibling impact
437 also bumps the plugin version: whoever merges second rebases. No guard, script or orchestrator template changed.

## Questions
None.
