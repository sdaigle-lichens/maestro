# One shared sha256 helper and one shared list-shortening helper for the worktree notices

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

A behaviour-preserving tidy-up from the agent-hand-offs epic-end refactor scout (group A, items 3 and 5; items 1 and 6 went to containerized-workers task 213). Backend code and tests only, plus the plugin rebuild and version bump.

1. sha256: the same one-line hex SHA-256 helper is defined privately three times, in the install module, the handoff-template sync module and the report-template sync module (verified 2026-12-13). Give it one exported definition in a module that imports only node built-ins (no node:sqlite, because the plugin's generated libs bundle these modules; reuse a fitting existing fs-only helper module if one exists, for example the one task 211 added, rather than create a new one) and make all three callers import it. Hashes must not change: existing stamps, seeds and recorded hashes are compared against it.

2. List shortening: the worktree-footprint module writes the 'show the first N entries, then say how many more' logic three times by hand (the NOT-copied notice with limit 20, and the .worktreeinclude copied and NOT-copied lines with limit 40, all ending ', and K more'), plus a fourth list form ending '... and K more' (verified 2026-12-13). Replace the copies with one helper that takes the list, the limit and the joining style, so every message stays byte-identical to today's output. Do not change any wording.

No other behaviour changes. Then rebuild the plugin libs, bump the maestro plugin patch version, and the user runs pnpm refresh:runtime so the .claude/scripts mirrors and the parity test agree.

## Acceptance criteria

- [ ] sha256 has one definition, in a module that imports no node:sqlite; the install, handoff-sync and report-sync modules import it; a search finds no other private sha256 copy in apps/maestro/src/core
- [ ] A test pins that the shared sha256 returns the same hex digest as before for a string and for a Buffer
- [ ] worktree-footprint's list shortening has one helper; every notice it prints is byte-identical to before, pinned by tests at and just past each limit (20 and 40) and for the '... and K more' list form
- [ ] Existing install, handoff-sync, report-sync and worktree-footprint tests pass unchanged
- [ ] The generated plugin libs are rebuilt and the parity test passes after pnpm refresh:runtime
- [ ] plugins/maestro plugin.json patch version bumped
- [ ] Full verification green at the landing

## Touched surfaces

- apps/maestro/src/core/install.ts, handoff-sync.ts, report-sync.ts (sha256 callers)
- apps/maestro/src/core/worktree-footprint.ts (list shortening)
- a shared fs-only helper module under apps/maestro/src/core (reuse 211's if it fits; owner: this task for sha256 only)
- plugins/maestro/scripts/lib/*.cjs (generated), .claude/scripts mirrors (pnpm refresh:runtime)
- plugins/maestro/.claude-plugin/plugin.json (version)
- parallel OK with containerized-workers 213 (install.ts, shared helper module, libs, plugin.json) and host-workers 300/304 (plugin.json): whoever merges second rebases and takes the next patch

## Blocked by

None — can start immediately
