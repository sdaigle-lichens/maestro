# The unit suite and just verify are back near their recorded wall time: measured, slow tests sped up, and duplicate or out-of-scope tests removed

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Apply the fast-suite skill from the previous task to the existing suites. First measure: the wall time of `just verify` per step (lint, check, typecheck, test) and of the apps/maestro unit suite, with the slowest test files and tests, using the same command apps/maestro/CLAUDE.md records for the 75 s figure (vitest's JSON reporter, `--project unit`). Compare with that figure and with tasks 195 and 214's reports, and find which files grew since 214.

Then cut the time: move decision and edge-case assertions in-process and keep one spawned run per script (task 214's rule); share fixtures; replace fixed sleeps and long timeouts with condition waits or injectable short timeouts; merge test files that repeat the same setup; remove exact duplicate tests and tests that cover behaviour that no longer exists or is now out of scope of the code they sit beside. Never delete the only assertion of a live behaviour: move it or keep it. Removing a test file or a whole describe block is listed in the report with the reason (duplicate of X, behaviour removed in task Y, covered in-process by Z). Includes test code and, where a timeout must become configurable, the source it tests; a change under plugins/ gets a patch version bump, and a plugin-entries source change needs the lib rebuild and refresh.

## Acceptance criteria

- [ ] The report holds a before baseline: just verify time per step, the unit suite's wall and summed time, and the 10 slowest test files
- [ ] The report holds the same measurements after, and the unit suite's wall time is at or below the figure recorded in apps/maestro/CLAUDE.md, or the report says what is left and why
- [ ] Every removed test file or describe block is listed with its reason; no live behaviour loses its only assertion
- [ ] No fixed sleep remains in the files touched
- [ ] apps/maestro/CLAUDE.md's recorded suite figures are updated to the new measurement
- [ ] just verify is green

## Touched surfaces

- apps/maestro/test/** (many files)
- packages/*/test or src tests if they are among the slowest
- possibly apps/maestro/src/core/plugin-entries/*.ts (configurable timeouts) and the generated plugins/maestro/scripts/lib/*.cjs plus .claude/scripts mirrors
- plugins/maestro/.claude-plugin/plugin.json (version) if plugins/ changes
- apps/maestro/CLAUDE.md (suite figures)
- overlaps every task that edits tests: merge after the ready tasks touching the same test files, this one rebases

## Blocked by

- `276-the-test-agent-loads-a-fast-suite-skill-that-keeps-new-tests-short-and-prunes-slow-duplicate-or-out-of-scope-tests.md`
