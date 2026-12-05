# The shipped default and tdd workflows route a builder's or scribe's partial hand-off and a fix made after the review back to the right step

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Seen three times in this epic, most recently on task 233 (2026-12-05): a builder that could not write a test file ended with a partial hand-off and the workflow had no edge for it, and a scribe that could not edit published plugin docs or found a code gap ended partial with nowhere to go. This project's own Backend workflow was fixed by hand with three condition edges; the shipped default and tdd workflows written at install have the same gap. Add, for each implementation step in the seeded default and tdd workflows, three condition edges with exactly these labels (one per builder when there are several, naming the builder in place of <builder>): builder to test 'PARTIAL: a test file or test run the <builder> could not write or make'; scribe to builder 'PARTIAL: a code change or published plugin doc the scribe may not make'; builder to reviewer 'a fix asked for after the review (by reviewer, refactor or scribe) is done: re-review'. Never use the reserved hand-off word blocked in a label: it means 'stop for the user' and must keep that meaning. Each new edge gets handoff details resolved through the same three tiers as other routes. An existing project receives them only through the maestro-update drift check, which already reports a workflow that differs from the seed; make it name these three routes as available to add, the same way it names the scribe-to-test route, and never apply them itself. Check that no new edge can loop without a bound (a test or the existing cap shows it). Build on task 227's approach for the scribe-to-test route (same seed, same drift offer), which lands first. Includes code in the seed and the drift check, the handoff seeds, user-facing messages in source, the maestro-update and maestro-architecture skill text, tests (seed contains the edges for one and for several builders and none in workflows without those steps; drift offer on a seed-current, an older and a hand-edited project), the rendered orchestrator handoff table and STEPS region (pnpm refresh:runtime), the plugin version bump (patch), regenerated libs and the parity test.

## Acceptance criteria

- [ ] The seeded default and tdd workflows carry the three edges with the exact labels above for each builder; workflows without those steps do not, and no label contains the word blocked
- [ ] Each new edge has handoff details; none can loop without a bound (checked, shown by a test or the existing cap)
- [ ] maestro-update's drift check names the three routes as available to add for a project that lacks them, does not offer them to one that has them, and never applies them (tests)
- [ ] The maestro-update and maestro-architecture skills describe the routes and how an existing project gets them; full suite green; plugin version bumped (patch), libs regenerated, refresh:runtime run and the parity test passes

## Touched surfaces

- apps/maestro/src/core seed (default and tdd workflows) and handoff seeds; workflow drift check and its plugin-entries bundle
- plugins/maestro/skills/maestro-update/SKILL.md and references/workflow-drift.md; .claude/skills/maestro-architecture
- rendered orchestrator handoff table and STEPS region (pnpm refresh:runtime)
- tests under apps/maestro/test
- plugins/maestro/.claude-plugin/plugin.json (version); generated plugins/maestro/scripts/lib/*.cjs and .claude/scripts mirrors
- blocked by 227 (epic install-update-hygiene), which touches the same seed and drift check
- parallel OK with the other tasks of this batch and with 217, 218, 222, 224, 225, 230, 232 and 234 on the plugin version and generated libs: whoever merges second rebases, rebuilds and takes the next patch version

## Blocked by

- `227-the-seeded-default-workflows-carry-a-route-from-the-scribe-step-back-to-the-test-step-for-a-test-change-the-scribe-cannot-make.md`
