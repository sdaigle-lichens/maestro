# Maestro workflows drop or script steps the model does not need to take

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Find steps in the maestro plugin's skills, agents, hooks and MCP server that cost model calls or context without changing an outcome: steps that can be removed, steps the model performs that a script or hook could do deterministically, and repeated reads or checks. Runs after the epic's other tasks so it works on the trimmed text. First deliver a ranked list of candidates (the step, where it lives, the saving, the risk) and get the user's approval; then build the approved ones. A candidate too large for this run becomes a new task through the epic manager. May change skills, agents, hook scripts and their TypeScript sources; then pnpm refresh:runtime and the parity test. Plugin version bump: patch, or minor only if it adds a skill, agent, command or hook event.

## Acceptance criteria

- [ ] The candidate list is recorded with each candidate's location, expected saving and risk, and the user's decision on each
- [ ] Each approved candidate is built, and normal and edge-case paths it touched still work, with tests for any new script or hook
- [ ] Rejected or deferred candidates are listed with the reason or the new task number
- [ ] Tests, lint and typecheck of the changed code pass, and the parity test passes after pnpm refresh:runtime
- [ ] plugins/maestro/.claude-plugin/plugin.json version is bumped

## Touched surfaces

- plugins/maestro/skills, agents, scripts (any)
- apps/maestro/src/core and plugin-entries, tests
- plugins/maestro/scripts/lib/*.cjs (generated) and .claude/scripts mirrors: rebase on the epic's merged tasks and rerun pnpm refresh:runtime, never hand-merge a bundle
- plugins/maestro/.claude-plugin/plugin.json (version, shared)

## Blocked by

- `278-the-maestro-plugin-loads-less-context-into-every-session-shorter-skill-agent-and-mcp-descriptions-mcp-instructions-sent-only-when-relevant-tighter-project-rules.md`
- `332-the-maestro-manager-skill-is-shorter-in-description-and-body-without-losing-any-rule-or-edge-case.md`
- `333-the-land-the-task-skills-and-the-orchestrator-body-say-the-same-with-less-text.md`
- `334-the-maestro-install-update-and-uninstall-skills-are-tightened-without-losing-any-path.md`
- `335-the-maestro-agents-have-one-line-descriptions-and-tighter-bodies.md`
- `336-maestro-hooks-inject-and-print-less-text-while-keeping-every-actionable-hint.md`
- `337-the-epic-mcp-server-sends-shorter-instructions-and-only-in-projects-set-up-for-managed-epics-or-tasks.md`
