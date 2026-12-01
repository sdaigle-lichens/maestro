# The orchestrator runs the project's own agent for a step before the plugin's, and flags a final step that ended with no HANDOFF

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

In task 190's run, the `test` step ended with no HANDOFF line and the orchestrator dispatched the plugin's `maestro:test` agent instead of the project's own `test` agent (trial-snags.md #7). Make the orchestrator resolve a step's agent to the project's copy first (`.claude/agents/<name>`), falling back to the plugin's namespaced agent only when the project has none, and flag a step that ends with no HANDOFF line, including the final stop, instead of continuing silently. Where this lives (the orchestrator template's wording, the rendered handoff table, or a hook) is to be confirmed from the code first; assumed, unverified that the template is the only place. Includes messages in source code, tests, re-rendered orchestrator (the user runs `pnpm refresh:runtime`) and a plugin patch bump.

## Acceptance criteria

- [ ] A step whose agent exists in the project's .claude/agents is dispatched to that agent, not the plugin's namespaced one; a test or render check covers it
- [ ] A step that ends with no HANDOFF line, including the final stop, is flagged to the user; a test covers it
- [ ] Full suite green; plugin.json patch bump, rendered orchestrator refreshed

## Touched surfaces

- plugins/maestro orchestrator template and its renderer in apps/maestro/src/core, possibly the SubagentStop handoff check
- .claude/skills/maestro/SKILL.md (rendered)
- plugins/maestro/.claude-plugin/plugin.json (version)
- merges after 198 (worktree-handoff-fixes) and 200, which both may change the orchestrator template; rebases onto main after them

## Blocked by

- `198-route-a-handoff-whose-label-is-close-to-but-not-exactly-one-of-the-workflow-s-edges.md`
- `200-docker-workers-notice-a-stale-task-body-a-git-rewritten-epic-state-and-an-in-container-merge-of-main.md`
