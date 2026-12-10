# The shipped default and tdd workflows route a builder's or scribe's partial hand-off and a fix made after the review back to the right step

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Seen three times in this epic, most recently on task 233 (2026-12-05): a builder that could not write a test file ended with a partial hand-off and the workflow had no edge for it, and a scribe that could not edit published plugin docs or found a code gap ended partial with nowhere to go. This project's own Backend workflow was fixed by hand with three condition edges; the shipped default and tdd workflows written at install have the same gap. Add, for each implementation step in the seeded default and tdd workflows, three condition edges with exactly these labels (one per builder when there are several, naming the builder in place of <builder>): builder to test 'PARTIAL: a test file or test run the <builder> could not write or make'; scribe to builder 'PARTIAL: a code change or published plugin doc the scribe may not make'; builder to reviewer 'a fix asked for after the review (by reviewer, refactor or scribe) is done: re-review'. Never use the reserved hand-off word blocked in a label: it means 'stop for the user' and must keep that meaning. Each new edge gets handoff details resolved through the same three tiers as other routes. An existing project receives them only through the maestro-update drift check, which already reports a workflow that differs from the seed; make it name these three routes as available to add, the same way it names the scribe-to-test route, and never apply them itself. Check that no new edge can loop without a bound (a test or the existing cap shows it). Build on task 227's approach for the scribe-to-test route (same seed, same drift offer), which lands first. Includes code in the seed and the drift check, the handoff seeds, user-facing messages in source, the maestro-update and maestro-architecture skill text, tests (seed contains the edges for one and for several builders and none in workflows without those steps; drift offer on a seed-current, an older and a hand-edited project), the rendered orchestrator handoff table and STEPS region (pnpm refresh:runtime), the plugin version bump (patch), regenerated libs and the parity test.

The scribe's ending rule (folded in from task 254, ticket review 2026-12-10). Post-mortem of task 227: the scribe ended `HANDOFF: test change needed that scribe cannot make` for a wording mismatch whose fix needed a source change (a seeded handoff body and the generated libs) plus a test pin. Per the handoff contract (task 114) the scribe's ending rule lives in two places: the ending note appended to the scribe's report seed (it reaches a resumed scribe, which never sees the SubagentStart block, task 088) and the 'Ending your run' section of the shipped scribe agent. Make both say the same three-way rule: (a) the scribe-to-test label only when every remaining edit is in a test file (a pin to widen or update); (b) when any other file must change too, even when the test edit follows from it, the scribe-to-builder label added above ('PARTIAL: a code change or published plugin doc the scribe may not make'); (c) in a workflow that has no such edge (a project that has not taken the drift offer), `HANDOFF: partial` with the reason, as today. The report seed's ending note is a new body version: keep the previous body in the prior-seeds list so existing stores upgrade. Also change 'once per run' to 'once per task' in the scribe-to-test handoff details seed to match the orchestrator template, again keeping the previous body as a prior seed. The orchestrator template is not changed by this part.

## Acceptance criteria

- [ ] The scribe report seed's ending note and the shipped scribe agent (and this repo's mirror `.claude/agents/scribe.md`) give the same rule: scribe-to-test for test-only edits, the scribe-to-builder PARTIAL label when another file must change too, plain `HANDOFF: partial` only where that edge does not exist; previous bodies kept as prior seeds
- [ ] The scribe-to-test handoff details say once per task, previous body kept as a prior seed; tests pin the new wording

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
- apps/maestro/src/core/report-defaults.ts (scribe report seed and prior seeds) and handoff-seeds.ts (scribe/test body and prior seeds), from 254
- plugins/maestro/agents/scribe.md and .claude/agents/scribe.md, from 254
- 227 is merged: build on it. Merge order 239 then 275, which rebases (275's never-refused list depends on these edges). Version, libs and mirrors overlap every open plugin task: whoever merges second rebases, rebuilds and takes the next patch version

## Blocked by

None — can start immediately
