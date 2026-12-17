# Every maestro skill description is shorter, existing projects get the orchestrator's new description, and the smaller skills' bodies are tightened

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

Part of epic token-saving. This task was narrowed from its original scope: agent descriptions moved to 335, hook text to 336, the MCP server to 337, and project rules were dropped (the plugin ships none of its own).

## What to build

Shrink what the maestro plugin's skills cost in context.

(a) The frontmatter description of every skill Claude can trigger itself in plugins/maestro/skills, and of the orchestrator template (templates/maestro/SKILL.md): one or two sentences, what it does plus "Use when..." with the key trigger phrases; move argument parsing, step lists and example lists into the body after checking the body already covers them; keep any instruction the caller needs at invocation time; fix descriptions that over-trigger. Not maestro-manager's description (task 332 owns it, after 235 widens its purpose); not maestro-install or maestro-uninstall (disable-model-invocation: true, they load no context; report them as not loaded).

(b) Install and update today copy the orchestrator template whole only when the project has none, and otherwise re-sync only its managed regions, so a new description would reach new installs only. Make install/update replace the orchestrator's description when it still equals a known earlier template description, and leave a hand-edited one alone (the prior-text approach the handoff seeds use). This task alone owns the orchestrator's description. This is code in apps/maestro with a test, a lib rebuild, then pnpm refresh:runtime (a sandboxed worker hands the user `! pnpm refresh:runtime`) and the parity test.

(c) The bodies and references/ files of the smaller skills (to-maestro-tasks, maestro-team-meeting, maestro-post-mortem, create-*, update-*, manage-marketplace, maestro-help, confidence-check): remove repetition and explanation that changes no decision, without dropping any rule, edge case or branch.

Tests that pin exact wording are updated only where the rule they guard survives in the new text. Edit plugin sources, never generated or synced copies. Plugin version bump (patch). Commit with a docs: or fix: prefix; never push.

## Acceptance criteria

- [ ] The report has a before/after table of character sizes for every description and every body or reference file touched, sorted by before size
- [ ] The report lists every trigger phrase dropped from a description, and every instruction removed from a body with where it still lives or why it is safe to drop
- [ ] No rule, edge case or branch the text handled before is lost; items deliberately not cut are listed with the reason
- [ ] A project whose orchestrator description equals an earlier template description gets the new one on install/update, and a hand-edited description is kept, with a test for both
- [ ] This repo's .claude/skills/maestro/SKILL.md carries the new description after pnpm refresh:runtime, and the parity test passes
- [ ] Every test pinning wording in a touched file still passes; any changed assertion is listed with the rule it guards and where that rule now lives
- [ ] Tests, lint and typecheck of the changed code pass
- [ ] plugins/maestro/.claude-plugin/plugin.json version is bumped (patch)

## Touched surfaces

- plugins/maestro/skills/*/SKILL.md frontmatter (except maestro-manager, maestro-install, maestro-uninstall)
- plugins/maestro/templates/maestro/SKILL.md (frontmatter only; this task alone owns the orchestrator description, 333 adds the shipped one to the known-earlier list if it must change it)
- Bodies and references/ of to-maestro-tasks, maestro-team-meeting, maestro-post-mortem, create-*, update-*, manage-marketplace, maestro-help, confidence-check
- apps/maestro/src/core install.ts / skill-regions.ts (orchestrator description re-sync) and tests (install.test.ts, parity.test.ts, help-surface.test.ts, plan-reviewer-157.test.ts and other tests reading these skills)
- plugins/maestro/scripts/lib/*.cjs (generated), .claude/scripts mirrors and .claude/skills/maestro (via pnpm refresh:runtime): shared with 333, 336, 338 and 330; parallel OK, the later merge rebases and reruns pnpm refresh:runtime, never hand-merges bundles
- Contract with the plan-reviewer agent (to-maestro-tasks/references/plan-review.md vs agents/plan-reviewer.md): stays consistent; merge order this task then 335, 335 re-checks
- Same skill files as 333 and 334 (frontmatter only here): merge order this task first, the others rebase
- plugins/maestro/.claude-plugin/plugin.json (version, shared: whoever merges later rebases and re-bumps)

## Blocked by

None — can start immediately
