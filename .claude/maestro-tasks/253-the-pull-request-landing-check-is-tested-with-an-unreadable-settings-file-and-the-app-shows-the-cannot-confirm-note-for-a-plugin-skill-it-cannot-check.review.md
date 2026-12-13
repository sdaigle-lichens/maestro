# 253: direction brief, round 1

## Goal

Close the two gaps left by 226:

1. A test that the pull-request landing check counts the pr skill as available, and does not block landing, when a settings file exists but cannot be read.
2. The app shows the report's cannot-confirm note instead of dropping it silently.

## Deviations

None from the ticket. Part 2 stayed a small renderer change, so it was not left out.

## Decisions

- The note is its own muted line with an info icon, under the amber suggestions notice. It shows with or without suggestions.
- The note's text is the report's `unconfirmedNote`, verbatim.
- The note has its own Dismiss button, separate from the amber notice's.
- There is no per-skill mark beside an unconfirmed skill id. Only the note names it.
- `SkillRefContext` is now exported so a test can render against a chosen report.
- From reading the code, no main-process change is needed: the whole report already crosses IPC.

## Touches

- `apps/maestro/src/renderer/src/components/skill-ref-mark.tsx`
- `apps/maestro/src/renderer/src/utils/skill-ref-context.tsx`
- `apps/maestro/test/renderer/skill-ref-mark.test.ts`
- Still to come, in the test step: the landing check test, next to the existing cases under `apps/maestro/test/core`
- Still to come, in the docs step: the `workflow-view` concept skill, which still calls the missing note a known gap

No file under `plugins/` changed, so there is no version bump.

## Sibling impact

None expected. The change is renderer and tests only.

## Questions

None.

## State

Not committed. The frontend agent reports that the type check passed and that 4 affected renderer test files (25 tests) passed. Part 1 is not written yet. Full verification left to the landing.
