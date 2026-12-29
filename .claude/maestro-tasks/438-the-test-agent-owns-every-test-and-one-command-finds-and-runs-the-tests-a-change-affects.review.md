## Goal
The test agent owns all tests. Builders list the tests their change breaks for @test. A new repo recipe, `just affected-tests`, finds and runs the tests a change affects.

## Deviations
- None from the ticket's scope.
- The recipe still misses the p030 files qa-probes-187 and qa-probes-187-round3. They start the changed script by a path string, not an import, and script names were left out on purpose as too broad (the ticket says so).

## Decisions
- New `brokenTests` field in the builder→@test handoff payload, grouped by reason (old rule, new rule). The reply gives only the count, and the reply format is unchanged (size caps).
- In a workflow with a builder and no test step, the builder fixes the tests it breaks. The only shipped workflow with that shape is the infra-only profile's `default`; this project has none.
- `just affected-tests` (scripts/affected-tests.mjs) selects by imports, changed text and a fixed list. When it can't work out the selection it exits 2 and prints `INCOMPLETE`. `--list` selects only. It is not published with the plugin.
- Plugin version bumped to 0.16.185 (patch).

## Touches
- plugins/maestro/agents (backend, frontend, mobile, infra, test)
- plugins/maestro/templates/maestro/SKILL.md
- apps/maestro/src/core/handoff-seeds.ts and its seed history
- scripts/affected-tests.mjs, justfile, .claude/rules/use-just-commands.md
- Project agents and skills
- The generated plugin libs and plugin.json

## Sibling impact
- A replacement for 437 is ordered after this task.
- Existing installs get the new handoff text through the seed history.
- The host must run `pnpm refresh:runtime` before the parity tests pass.

## Questions
None.
