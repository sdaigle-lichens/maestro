# Manager review brief — task 227

## Goal
Gap-fill of the scribe-to-test route, as agreed with the manager. Task 183's route and label are kept exactly.

## Deviations
- No seeded workflow was missing the route: only default, tdd and Tests have both a scribe and a test step, and 183 already routes all three.
- The bounded loop has no runtime per-edge cap. The bound is structural (scribe runs after test; the one labelled edge is the only way back) plus a once-per-run/once-per-task rule in prose (handoff details, orchestrator template).
- One renderer comment (pair count 23 -> 25) in global-handoffs-tab.tsx.

## Decisions
- Handoff details added as seed `scribe/test` in SEED_HANDOFFS (25 pairs), resolved through the usual three tiers.
- maestro-workflow-drift.cjs gives each workflow an `offers` list: offered only for a workflow with both steps and no scribe-to-test condition edge under any label (a reworded hand edit is not offered another).
- Label constant exported from plugin-entries/maestro-seed.ts so the drift script and seed share it.
- Plugin 0.16.20 -> 0.16.21.

## Touches
apps/maestro/src/core: handoff-seeds.ts, plugin-entries/maestro-seed.ts. plugins/maestro: scripts/maestro-workflow-drift.cjs, templates/maestro/SKILL.md, skills/maestro-update (SKILL.md, references/workflow-drift.md), plugin.json, generated scripts/lib. .claude/skills/maestro-architecture handoff-contract.md. Tests: new scribe-test-route-227.test.ts, handoffs.test.ts, parity.test.ts. Renderer: global-handoffs-tab.tsx comment.

## Sibling impact
Overlaps other tasks on plugin version, generated libs and the orchestrator template; whoever merges second rebases, rebuilds and takes the next patch version.

## Questions
- Is a prose-only once-per-task limit acceptable, or should a runtime cap be a follow-up ticket?
