# Share the implementation-agent fallback in the seed and reuse the handoff-id helpers in handoff payloads

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

A small refactor with no behaviour change, from the worktree-handoff-fixes epic's end-boundary refactor scan (.claude/epics/worktree-handoff-fixes/boundary/end-1/code-graph-refactor-scout.md, proposals 2 and 3 only; the user declined 1, 4 and 5).

1. The seed's fallback list of implementation agents (use the detected ones, else the backend agent) is written twice: once where the seeded agent names are worked out and once where the default config is built, and the comments there say the two must agree. Move that decision (and the infra-only decision too, if both places make it the same way) into one helper both use, so they cannot drift.

2. The handoff-payload module splits a handoff id into sender and receiver by hand when it reads a project handoff file, and builds the `sender/receiver` id by hand when it lists payload routes, while the handoff-seeds module already exports helpers for both (split, which also validates the id and throws on an invalid one, and build). Use those helpers. Reading a project handoff for an invalid id must still return null, not throw (the existing try/catch around the read is expected to keep that; assumed, unverified: confirm it).

The seed code is bundled into the maestro plugin's generated hook libs, so the change also needs: the plugin libs rebuilt (`just plugin-libs`), a patch bump of the maestro plugin's version, the repo's tracked runtime copies refreshed (`pnpm refresh:runtime`, which a sandboxed session hands to the user as `! pnpm refresh:runtime`), and the parity test green.

## Acceptance criteria

- [ ] The implementation-agent fallback (and any shared infra-only decision) lives in one helper used by both the seeded-agent-names code and the default-config code; the duplicated expression is gone.
- [ ] handoff-payload.ts uses the handoff-seeds split and build helpers instead of splitting and joining the id by hand.
- [ ] Reading a project handoff for an invalid handoff id still returns null; a test covers it if none does.
- [ ] The generated seed config and the payload routes are unchanged (existing tests pass without edits to expected output).
- [ ] plugins/maestro/scripts/lib bundles rebuilt from source, plugins/maestro/.claude-plugin/plugin.json bumped by one patch, .claude/scripts mirrors refreshed, and the parity test (test/core/parity.test.ts) passes.
- [ ] The full verification (`just verify`) is green on the final commit.

## Touched surfaces

- apps/maestro/src/core/seed.ts
- apps/maestro/src/core/handoff-payload.ts
- apps/maestro/src/core/handoff-seeds.ts (read only, helpers reused)
- plugins/maestro/scripts/lib/*.cjs (generated)
- .claude/scripts/ mirrors (generated)
- plugins/maestro/.claude-plugin/plugin.json (version: this task bumps patch; on rebase, the next patch above the last merge)
- Shares plugin.json and generated libs with any other epic's open plugin task: whichever merges later rebases, rebuilds and takes the next patch

## Blocked by

None — can start immediately
