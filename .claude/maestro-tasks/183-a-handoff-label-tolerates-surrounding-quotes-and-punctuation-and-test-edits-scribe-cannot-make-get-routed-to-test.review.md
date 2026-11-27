## Goal

HANDOFF labels are read without surrounding quotes or trailing punctuation, and scribe gets a condition label that routes test work it cannot do to @test.

## Deviations

- None from the ticket's direction. The scribe -> test edge is added to the default, tdd and Tests workflows in the seed, and to default, tdd, Tests, Backend and Frontend in this repo's maestro.json. It is not added to infra-only or Documentation.

## Decisions

- Label text: `test change needed that scribe cannot make` (new `scribe-test-label.ts`).
- Normalisation lives in `lastHandoffLabel` via a new `normalizeHandoffLabel`, so the stop hook check, payload routing and hand-back recovery share one reading.
- A SendMessage hand-back line that starts with a quote is now recognised.
- Custom workflows are not rewritten; `maestro-update` step 8 says once that the route is available to add.

## Touches

- `apps/maestro/src/core`: `handoff-label.ts`, `scribe-test-label.ts` (new), `seed.ts`, plugin-entries libs (`maestro-seed`, `maestro-session`)
- `plugins/maestro`: `agents/scribe.md`, orchestrator template, `maestro-update` skill, `plugin.json` 0.15.19 -> 0.15.20
- `.claude/maestro.json`, `.claude/agents/scribe.md` (mirror)
- Tests: `handoff-label-quotes-183.test.ts` (new, 21 tests)

## Sibling impact

- `.claude/scripts` mirrors and the rendered orchestrator are stale until `pnpm refresh:runtime` runs; 6 parity-style tests fail until then.
- `worktree-deps.test.ts` has one failure that looks caused by this containerized session, not by the change; unchecked on a clean main.

## Questions

- None.
