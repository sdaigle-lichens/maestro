# Full verification finishes faster for workers: measured, the slowest causes fixed, and parallel workers don't slow each other down

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Workers run the full verification (`just verify`: ESLint, the Prettier check, type checking and the test suites) before every report and after every merge, and it feels slow. Recent worker logs show the test step at about 3-4 minutes on green runs and up to 7-8 minutes on red runs under load, and uncached lint and the format check each over a minute. Several workers often verify at the same time on one machine, and some tests at vitest's 5000 ms default timeout fail under that load and force re-runs.

First measure, then fix what the measurement shows. Record a baseline: the time for each verify step, cached and uncached, and the slowest test files. Then fix the biggest causes. Ideas so far, all unverified: speed up or split the slowest test files; make the tests that time out under load independent of wall-clock timing instead of raising their timeout; keep several workers' full-suite runs on one machine from starving each other; make sure turbo, ESLint and Prettier caches are actually used. Includes test code, test and build configuration, possibly the just recipes and the plugin's verification guidance; a change under plugins/ gets a patch version bump.

## Acceptance criteria

- [ ] The task report holds a measured baseline of `just verify`: time per step (lint, check, typecheck, test), cached and uncached, and the slowest test files
- [ ] The causes found are fixed, and the report shows before/after timings of the same measurements
- [ ] Tests that hit the 5000 ms default timeout under load no longer fail spuriously; fixed by removing their slowness or timing dependence, never only by raising a timeout
- [ ] Two workers verifying at once no longer push tests into timeouts, or the report states why that is not addressed
- [ ] No coverage is lost: no test removed or skipped, and lint, format and type-check coverage unchanged
- [ ] If plugins/ changes, its plugin.json is patch-bumped; full suite green

## Touched surfaces

- apps/maestro/test/** and apps/maestro/vitest.config.ts (shared with 192 and 194, which add tests)
- root package.json, turbo.json, justfile, eslint and prettier config
- possibly plugins/maestro scripts or skills that describe verification
- plugins/maestro/.claude-plugin/plugin.json (version, shared): merge order 192, 194, then this task, which rebases

## Manager direction

- **Known timeouts (measured by the 192 worker on 2026-11-29; start from these).**
  - `apps/maestro/test/core/epics-cli.test.ts` › `watch (176)` › "does not announce an acknowledged report or an answered review, and loses nothing on a restart". It times out at 5000 ms even with its file run alone under load, on main (`3fce4bb`, 7.9 s) and on task-192 (5.5 s): 61 passed and 1 failed in both. The load average was about 24 on 8 cores, and neither the test file nor `maestro-epic.cjs` differs between the two. This one is real slowness, not only contention.
  - Timeouts in the same full run that passed when their files ran alone: two other `epics-cli` tests, and the manager-review-protocol test "150: a redirect re-runs the manager review..." in both its installed and plugin copies.

## Blocked by

None — can start immediately
