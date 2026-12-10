# The scribe uses the scribe-to-test route only when every remaining edit is a test edit, and ends partial when a source change is needed too

> **Closed (ticket review, 2026-12-10): folded into task 239**, which adds the seeded scribe-to-builder
> route `PARTIAL: a code change or published plugin doc the scribe may not make`. Ending the mixed case
> on a plain `HANDOFF: partial` (below) would have contradicted that route, so 239 now owns the
> scribe's ending note and names its label instead.

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Post-mortem of task 227: the scribe ended `HANDOFF: test change needed that scribe cannot make` for a wording mismatch whose fix needed a source change (a seeded handoff body and the generated libs) plus a test pin, not a test-only edit. Per the maestro-architecture handoff contract (task 114), the scribe's ending rule lives in two places: the ending note appended to the scribe's report seed (it reaches a resumed scribe, which never sees the SubagentStart block, task 088) and the 'Ending your run' section of the shipped scribe agent. (1) The scribe report seed's ending note does not mention the scribe-to-test label at all: add that the label is used only when every remaining edit is in a test file (a pin to widen or update), and that when any other file must change too, even when the test edit follows from it, the scribe ends `HANDOFF: partial` with the reason. This is a new seed body version: keep the previous body in the prior-seeds list so existing stores are upgraded. (2) The shipped scribe agent (and this repo's mirror) already says 'Use it only for test edits; any other leftover is partial': add one clause naming the mixed case. (3) In the scribe-to-test handoff details seed, change 'once per run' to 'once per task' to match the orchestrator template, with its previous body kept as a prior seed. The orchestrator template is not changed. Including tests that pin the new wording, the plugin patch version bump, regenerated libs and refreshed mirrors (pnpm refresh:runtime), and the parity test.

## Acceptance criteria

- [ ] The scribe report seed's ending note says the scribe-to-test label is for test-only edits and that a mixed source-plus-test need ends HANDOFF: partial; the previous body is a prior seed so existing stores upgrade
- [ ] The shipped scribe agent and its mirror name the mixed case the same way
- [ ] The scribe-to-test handoff details say once per task, previous body kept as a prior seed
- [ ] Tests pin the new wording; the full suite is green; plugin version bumped (patch), libs regenerated, parity passes

## Touched surfaces

- apps/maestro/src/core/report-defaults.ts (scribe report seed and prior seeds), apps/maestro/src/core/handoff-seeds.ts (scribe/test body and prior seeds)
- plugins/maestro/agents/scribe.md and .claude/agents/scribe.md
- plugins/maestro/.claude-plugin/plugin.json (version); generated plugins/maestro/scripts/lib/*.cjs and .claude/scripts mirrors
- tests under apps/maestro/test
- parallel OK with the approval-guard refactor task and the containerized-workers tasks on the plugin version and generated libs: whoever merges second rebases, runs pnpm refresh:runtime and takes the next patch version

## Blocked by

None — can start immediately
