# Manager review brief — task 208

## Goal
Behaviour-preserving refactor: one shared helper for the seed's implementation-agent fallback and infra-only decision; handoff-payload reuses handoff-seeds' id helpers.

## Deviations
None from the ticket. The ticket's "move the decision into one helper" is met by a single private `chainProfile`, which replaces `isInfraOnlyChain` (both sites decided infra-only identically, so it is shared).

## Decisions
- `chainProfile(implAgents)` returns `{ impl, infraOnly }` and stays private to `seed.ts`; no signature change.
- `readProjectHandoff` renames its parameter `handoffId` to `id` (avoids shadowing the imported `handoffId`). An invalid id makes `splitHandoffId` throw inside the existing try/catch, so it still returns null.

## Touches
- `apps/maestro/src/core/seed.ts`
- `apps/maestro/src/core/handoff-payload.ts`
- `plugins/maestro/scripts/lib/maestro-seed.cjs`, `maestro-session.cjs` (generated)
- `plugins/maestro/.claude-plugin/plugin.json` (0.15.36 -> 0.15.37)

## Sibling impact
Shares plugin.json and the generated libs with any other open plugin task in the epic. A later merge rebases, rebuilds and takes the next patch.

## Questions
None. The invalid-id null test is still to be written by @test.
