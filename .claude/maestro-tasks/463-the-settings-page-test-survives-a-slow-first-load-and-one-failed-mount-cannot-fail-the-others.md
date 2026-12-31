# The settings page test survives a slow first load, and one failed mount cannot fail the others

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

The renderer test of the Maestro settings page (`maestro-settings-page-456.test.ts`) failed all 37 of its tests in one full run and passes alone, where its first test takes about 20 seconds (post-mortem item p062 of the epic manager-sidebar). Each mount resets the module registry and imports the whole route tree again, and the first import happens inside the first test's own time limit. The mount helper reads a shared root after its awaits, so a mount whose test already timed out can finish late and render into the next test's root. That this cascade is the cause is assumed, unverified.

- First reproduce it: force one slow or failing first mount and show what the later tests do. If the reproduction shows another cause, stop and report it before changing the approach.
- Load the route tree outside any single test's time limit: with a top-level import, or in a hook that carries its own explicit limit inside this test file. A plain `beforeAll` is not enough: hooks get Vitest's default 10 seconds. A limit local to this file is allowed; the shared configuration stays unchanged. Keep whatever module reset the tests need for a clean dev stub.
- Each mount owns its own host and root, and a mount whose test has ended renders nothing.
- Same assertions and same 37 tests.

Kinds of change: test code only. No application code, no plugin file, no version bump.

## Acceptance criteria

- [ ] The report shows the reproduction: with a forced slow or failed first mount, how many tests fail before and after the change. After it, only the forced test fails.
- [ ] The file passes alone, and three times in a row while other renderer tests run beside it.
- [ ] All 37 tests keep their assertions; the shared test configuration is unchanged.
- [ ] The report gives the first test's time before and after, on the same machine.

## Touched surfaces

- apps/maestro/test/renderer/maestro-settings-page-456.test.ts
- possibly one new helper under apps/maestro/test/
- parallel OK with 458 (renderer tests of the Maestro page): whoever merges second rebases

## Blocked by

None — can start immediately
