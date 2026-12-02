# Cut the unit suite's wall time by testing logic in-process and spawning each script only to prove it runs

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

The apps/maestro unit suite (about 261 files, 4956 tests) takes about 190 s of wall time and 1446 s summed across files, while every test passes. Measured on 2026-12-01: building a test project is cheap (git init 7 ms, runtime install 26 ms, first commit 51 ms), so sharing fixtures saves little. The time is in starting real processes: each Node process costs about 50 ms on a quiet machine and much more under the parallel suite. 126 test files spawn Node scripts and only 6 use beforeAll.

Make the slow files cheaper without losing coverage. The rule: test decisions and edge cases by calling the TypeScript functions in-process, and keep one or two spawned runs per script, proving the installed copy runs and wires up. Do not delete a behaviour assertion: move it in-process or keep it.

Targets, slowest first (measure before and after; file times from the 2026-12-01 run):
1. worker-prune-docker-180 (51 s; slowest tests 3 to 4.6 s): the fake docker is a Node script, so every docker call starts a Node process, and several tests repeat everything for the real run and the dry run. Make the fake a small sh script, or drive the prune decisions in-process with an injected runner, and keep 1 or 2 end-to-end runs.
2. session-end-resumable-159 (79 s, 75 tests of about 1 s): every case runs 3 resumable reasons x 2 cleanup copies (.cjs and .sh) through real spawned hooks. Check the sweep and restore rules in-process; keep one real spawned run per cleanup copy and reason class.
3. sandbox-allow-script (38 s), install (37 s), pr-record-193 (36 s; check whether real remotes are needed for more than 2 or 3 tests), session-name-hook, per-session-state, epics-cli, epic-boundary-cli: same approach where it fits.
4. The landing-* family (25 files, 10 of them for task 192: -qa, -r2 to -r7, -r7-repo-config, -review3): merge files per subject so setup is not repeated, drop assertions that are exact duplicates, and make the lock-wait timeout (about 1.7 s in landing-192-qa) configurable so the test can use a short one.

Also: the suite run exits 1 even with all tests passing, because of unhandled errors (a missing maestro-channel-write-guard.cjs and lib/maestro-session.cjs module loaded from a test temp dir, and kill ESRCH from the storybook/playwright project). Find their sources and fix them so a green run exits 0. Update apps/maestro/CLAUDE.md, which still says the suite runs in about a second, with the measured time.

This is test code plus at most small testability seams in source (an injected runner or a timeout option). If a seam lands in a module the plugin bundles (src/core/plugin-entries' import graph), rebuild the plugin libs and bump the maestro plugin patch version; otherwise no plugin change.

## Acceptance criteria

- [ ] The before and after wall time and summed file time of the unit project are recorded in the report, measured the same way
- [ ] worker-prune-docker-180 and session-end-resumable-159 each run in under a third of their 2026-12-01 time, with every behaviour they asserted still asserted (in-process or spawned)
- [ ] Each script these files cover is still run for real by at least one spawned test
- [ ] The landing-192 regression files are merged per subject, with no behaviour assertion lost
- [ ] A run where every test passes exits 0 (the unhandled errors are fixed at their source, not silenced)
- [ ] apps/maestro/CLAUDE.md states the measured suite time
- [ ] just verify passes

## Touched surfaces

- apps/maestro/test/core/*.test.ts (the files named above), apps/maestro/test/helpers/*
- apps/maestro/vitest.config.ts (only if needed)
- small testability seams in apps/maestro/src/core (worker launcher prune runner, landing lock timeout), possibly
- apps/maestro/CLAUDE.md
- plugins/maestro libs and plugin.json version only if a seam lands in a bundled module
- parallel OK with 213: whichever merges second rebases. The landing-* consolidation rebases onto multi-epic-coordination 212, which changes landing-guards' merge refusal; do that part last

## Blocked by

- `216-a-docker-worker-runs-the-project-s-full-verification-inside-its-container.md`
