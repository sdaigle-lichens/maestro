# Direction brief: task 239, round 1

## Goal

The seeded `default` and `tdd` workflows route a builder's partial hand-off to the test step, a scribe's partial hand-off to the builder, and a fix made after the review back to the reviewer. Existing projects are only offered these routes by the maestro-update drift check. Includes the scribe's three-way ending rule folded in from 254.

## Deviations

- **Scribe-to-builder label with several builders:** it ends with ` (<builder>)`, because identical labels from one sender would make the second builder unreachable. With one builder it is exactly the ticket's label. The ticket asks for "exactly these labels" and only uses `<builder>` in the builder-to-test one.
- **Not added to** the seeded `Tests` workflow (its builders are off the success path) or to an infra-only `default` (it has no test step).

## Decisions

- **Loop bound:** stated in each route's handoff details, as in 227. The runtime has no counter. Builder to test: once per task. Scribe to builder: once per task. Builder to reviewer: one re-review per request made after the review.
- **Bare `HANDOFF: partial`:** where exactly one PARTIAL edge leaves the sender, the existing near-miss rule now routes it along that edge instead of stopping to ask. The scribe rule says to write the bare word only when its routes have no such label. The 183 test was updated to match.
- **Multi-builder `default`:** a PARTIAL from the first builder goes to the test step before the next builder and the manager review have run. This follows from the ticket's edge.
- Changed handoff and report bodies keep the previous body as a prior seed. `scribe/test` now says once per task.

## Touches

- `apps/maestro/src/core`: `builder-followup-routes.ts` (new, the one place the labels are spelled), `seed.ts`, `handoff-seeds.ts`, `report-defaults.ts`, `plugin-entries/maestro-seed.ts`
- `plugins/maestro`: `maestro-workflow-drift.cjs`, the maestro-update skill and its `workflow-drift.md`, `agents/scribe.md`, regenerated libs, version 0.16.62
- `.claude/agents/scribe.md`, `.claude/reports/scribe.md`, maestro-architecture's `handoff-contract.md`
- Five existing test files adjusted; new coverage comes from the test step

## Sibling impact

- **275** rebases on this: its never-refused list depends on these edges, and must accept the ` (<builder>)` suffix.
- Plugin version, libs and `.claude/scripts` mirrors overlap every open plugin task.

## Questions

1. Is the ` (<builder>)` suffix on the scribe-to-builder label acceptable when a workflow has several builders?
2. Is a bound stated in the handoff details enough for "none can loop without a bound", as it was for 227, with tests pinning the wording?
