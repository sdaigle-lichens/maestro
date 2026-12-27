# 363 commit request 2: fix for the rail badge lag (manager direction after commit 122dc977)

## Changed
- apps/maestro/src/core/managers-live-updates.ts: `refreshPanes` waits for any running refresh, then drops the cached transcripts and starts a refresh in one synchronous step.
- apps/maestro/src/main/managers-rail.ts: passes `inFlight` and `refreshManagers` directly. The `freshRefresh` helper is removed.
- apps/maestro/test/core/managers-live-updates-363.test.ts: new test with fake timers and the fake source. An event during a running backstop refresh leaves the badge unread about 1.25 s later. A control run without the fix keeps the stale badge.
- apps/maestro/.claude/skills/managers-rail/SKILL.md: documents the event path and the "refresh must start at once" contract.

## Did
- @backend: wrote the fix and the test.
- @reviewer, round 3: SUCCESS.
- @scribe: updated the skill doc.
- @frontend and @test: skipped. There is no renderer change, and @backend wrote the unit test.

## Deviations from the ticket
None.

Left unchanged, as before 363: reply and menu presses still drop the cache and then refresh without waiting. The herdr events that follow them correct the badge within about a second.

## Verified
- Run on the working tree on top of 122dc977ed623d7f9fcbdcd26544047d521befad:
  - `just typecheck`: ok
  - the 7 affected test files: 298 passed, 0 failed, 5 skipped
  - ESLint and Prettier: clean
- Full verification left to the landing.

## Commit
Branch task-363. Stages exactly the 4 files above.

Proposed message:
```
fix(maestro): keep rail badge current after a fast turn during a refresh (363)

When an event arrives while a refresh is running, refreshPanes now waits
for that refresh to finish, then drops the cached transcripts and starts
a new refresh in one synchronous step. A transcript read taken before the
event can no longer overwrite the newer state, so the rail badge catches
up within about a second.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```
