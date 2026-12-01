# Review brief: task 203 (manager direction check)

## Goal
Step agents resolve to the project's `.claude/agents/<name>` first, then `maestro:<name>`; a step that ends with no HANDOFF line, including the final one, is flagged.

## Deviations
None from the ticket. The ticket's "assumed, unverified that the template is the only place" held for agent resolution (template wording only, no code resolver).

## Decisions
- **Agent resolution:** Step 3 wording in the orchestrator template says to dispatch `subagent_type: "<name>"` when `.claude/agents/<name>.md` exists, else `maestro:<name>`. Consistent with 208's `seed.ts` fallback, which detects project agents first.
- **No-HANDOFF flag (manager asked which I chose):** reused the existing `missing` issue kind from 198's `handoff-issues`, no new kind and no separate path. The gap was that a stop with no hand-back call stays "pending interim" and the final step never gets a later check. Fix: `settleInterimStops` gets a `final` parameter promoting every pending stop to `missing`; `handoff-issues --final` passes it; the template tells the orchestrator to run it after the last agent step; `done` refuses while a stop is unflagged.
- Plugin patch bump 0.16.0 -> 0.16.1.

## Touches
- `apps/maestro/src/core/interim-stop.ts` (plugin-entry source, `settleInterimStops`)
- `plugins/maestro/scripts/lib/maestro-session.cjs` (generated)
- `plugins/maestro/scripts/maestro-task-status.cjs` (`handoff-issues --final`, `done` refusal)
- `plugins/maestro/templates/maestro/SKILL.md` (Step 3 wording)
- `plugins/maestro/.claude-plugin/plugin.json`

## Sibling impact
Rendered orchestrator, `.claude/scripts` mirrors and settings need `! pnpm refresh:runtime` (sandbox can't write them). Until then 6 parity tests are red. Tests are owed to @test.

## Questions
None.
