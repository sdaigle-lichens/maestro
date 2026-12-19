# The epics CLI pane-id test no longer fails when the random temp folder name contains w2

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Post-mortem p050. A test in the epics CLI tests (the 176 pane id case) checks that `show` does not print worker w2 after its add-worker was refused for a bad pane id. It asserts the output does not contain the bare text w2, but the output also holds a random temporary folder path that sometimes contains w2, so the test fails at random (it turned 366's merge-turn suite red once). Make the assertion check for the worker w2 itself (its listed worker entry), not any w2 substring, so the test still fails if w2 is recorded and never fails because of the temp path. Test-only change; no product code changes. Assumed, unverified: the `show` worker line format is stable enough to match on.

Added (post-mortem p060, user-approved): a second flaky assertion of the same kind, in the verify-runs tests (the `just verify-stats` case that groups valid runs by environment). It checks the host row's valid-run count is not 3 with a pattern that also matches any later column holding a lone 3, such as a measured peak memory of "3 MB"; it turned 373's merge-turn suite red once. Make it check the valid-runs column itself, so it still fails on a count of 3 and never on a machine measurement. Test-only as well.

## Acceptance criteria

- [ ] The assertion fails if worker w2 is recorded and listed by show, and passes otherwise regardless of the temp folder name
- [ ] A test run with a temp root whose name contains w2 passes (forced in the test or shown once by hand)
- [ ] The verify-stats assertion fails when the host row's valid-run count is 3 and passes whatever the RAM, time or CPU columns hold (shown with a row whose memory figure is 3 MB)
- [ ] No product code or plugin file changes, so no plugin.json bump

## Touched surfaces

- apps/maestro/test/core/epics-cli.test.ts
- apps/maestro/test/core/verify-runs.test.ts
- parallel OK with 373-378: touches no shared surface

## Blocked by

None — can start immediately
