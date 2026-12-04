# The seeded default workflows carry a route from the scribe step back to the test step for a test change the scribe cannot make

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Reported by another session's manager (walking-skeleton-manager, project acces-portail-email, 2026-12-03), passed on at the user's request. Idea: add a condition route from scribe to test, labelled 'test change needed that scribe cannot make', to each seeded default workflow that has both a scribe step and a test step. Today the maestro-update drift check (task 162) only offers that route to existing projects as a hand edit, so a new install never gets it. Assumed, unverified: that the seeded defaults do not already carry the route, that the drift check is where it is offered today, and that the route is safe on every workflow that has both steps (a workflow whose scribe runs after the test step may loop; check for a bounded loop or an existing condition-edge cap before adding it). Decide with the user's wording in the task: the label text above is the proposal, and the same label must be used in the seed, the drift offer and the handoff text so they agree. Build: the route in each seeded default workflow that has both steps, the handoff details for the new edge (the payload the scribe sends the test agent, resolved through the same three tiers as other routes), the drift check no longer offers it as a missing hand edit for a project that already has it, and a project forked from an older seed still gets the offer. Updating the seeded workflows reaches an existing project only through maestro-update, so say that in the skill text. Including the rendered orchestrator's handoff table and its STEPS region (pnpm refresh:runtime re-syncs them), user-facing messages in source, tests (seed contains the route for each workflow with both steps and none without; the drift check on a seed-current, an older and a hand-edited project), the maestro-architecture skill where it describes the default workflows, the plugin version bump (patch), regenerated libs and mirrors.

## Acceptance criteria

- [ ] Every seeded default workflow that has both a scribe and a test step has the scribe-to-test condition route; a workflow lacking either step does not
- [ ] The route has handoff details and the label matches in the seed, the drift offer and the handoff text; the route cannot loop without a bound (checked, and a test or the existing cap shows it)
- [ ] The maestro-update drift check does not offer the route to a project that has it and still offers it to one forked from an older seed, with tests for both
- [ ] The maestro-update skill and the maestro-architecture skill describe the route and how an existing project gets it; the full suite is green; plugin version bumped (patch), libs regenerated, parity passes

## Touched surfaces

- apps/maestro/src/core seeded default workflows and their handoff seeds; plugins/maestro/skills/maestro-update drift check (task 162)
- rendered orchestrator handoff table and STEPS region (pnpm refresh:runtime)
- plugins/maestro/skills/maestro-update/SKILL.md, .claude/skills/maestro-architecture
- plugins/maestro/.claude-plugin/plugin.json (version); generated plugins/maestro/scripts/lib/*.cjs and .claude/scripts mirrors
- tests under apps/maestro/test
- overlaps the first task written with it and containerized-workers tasks 218, 221, 222, 223 and 225 on the plugin version, generated libs and the orchestrator template: parallel OK, whoever merges second rebases, rebuilds and takes the next patch version

## Blocked by

None — can start immediately
