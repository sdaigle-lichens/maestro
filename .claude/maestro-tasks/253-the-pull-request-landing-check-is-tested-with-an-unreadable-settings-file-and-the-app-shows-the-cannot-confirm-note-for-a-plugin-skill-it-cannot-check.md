# The pull-request landing check is tested with an unreadable settings file, and the app shows the cannot-confirm note for a plugin skill it cannot check

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Follow-up to task 226, which made the stale-reference check report a plugin skill as 'cannot confirm' (report fields `unconfirmed` and `unconfirmedNote`) when a settings file exists but cannot be read (EACCES/EPERM), instead of listing it as dangling. Two gaps it left. (1) A test: the pull-request landing check (the pr-skill availability check used by the task-status landing path, via whyUnavailable) has no test for a settings file that exists but cannot be read. Add one proving the skill counts as available and landing is not blocked, next to the existing missing, unparseable and readable-not-enabled cases. (2) The desktop app's dangling-skill view shares the same detection but ignores the new optional fields, so an unconfirmed skill silently disappears from the list. Show the report's `unconfirmedNote` (already in the report object the app receives over IPC; assumed, unverified that no main-process change is needed) as a muted 'cannot confirm' line where dangling skills are shown, with a renderer test. If showing it turns out to need more than a small renderer change, do part (1) only and say so in the report. No plugin file is expected to change; if one does, bump the plugin patch version.

## Acceptance criteria

- [ ] A test covers the pull-request landing check when a settings file exists but cannot be read: the pr skill counts as available and landing is not blocked
- [ ] The app's dangling-skill view shows the report's cannot-confirm note for an unconfirmed plugin skill instead of dropping it silently, with a renderer test (or the report says why this part was left out)
- [ ] The full suite is green

## Touched surfaces

- tests under apps/maestro/test (skill availability / landing check, renderer)
- apps/maestro/src/renderer: the component that shows dangling skills (skill-ref-mark or the workflows route)
- no plugin file expected, so no version bump; parallel OK with every other task

## Blocked by

None — can start immediately
