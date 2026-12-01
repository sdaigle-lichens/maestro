# The start and end skills picker offers a plugin skill under the same name maestro.json stores, without a doubled plugin prefix

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

In the desktop app's Maestro page, the start and end skills lists (all five: /maestro start and end, /to-maestro-tasks start, maestro-manager start and end) offer plugin skills with the plugin name doubled, e.g. `code-graph:code-graph:refactor-scout`. Cause (checked): skill discovery already returns plugin skills plugin-qualified (`code-graph:refactor-scout`) and keeps Maestro's own skills bare (`confidence-check`), and the renderer's list-id helper prefixes the source a second time, which also turns `confidence-check` into `maestro:confidence-check` while `maestro.json` stores it bare. Make the picker offer exactly the id discovery returns, so a picked skill is stored as `code-graph:refactor-scout` or `confidence-check`, and an existing list entry in either form is still recognised (not flagged as missing). Includes a test of the ids the picker offers and stores, and a plugin patch bump only if anything under plugins/ changes.

## Acceptance criteria

- [ ] The picker offers a non-Maestro plugin skill as `<plugin>:<skill>` (single prefix) and a Maestro skill bare, in all five lists
- [ ] Picking one stores that same id in .claude/maestro.json; existing entries `code-graph:refactor-scout` and `confidence-check` show as known, not missing
- [ ] A test covers the offered and stored ids; full suite green

## Touched surfaces

- apps/maestro/src/renderer/src/routes/maestro.tsx (skill list id), possibly apps/maestro/src/core/discovery.ts (read only)
- apps/maestro/test (new test)
- no plugin files expected; if any change, plugins/maestro/.claude-plugin/plugin.json patch bump
- parallel OK with 202 and 204 (no shared files expected); if it bumps plugin.json, it merges after them and rebases

## Blocked by

None — can start immediately
