# The worker-code-mode-cli-187 tests pass on any developer machine and in the sandbox, so the full suite is green again

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Eight tests in `apps/maestro/test/core/worker-code-mode-cli-187.test.ts` fail on the main checkout and in every recent task (201, 202, 205), which makes the full suite red for every landing. Task 201 reported they fail only where `claude` is not on PATH. That cause is assumed, unverified: find the real cause first. The test runs the worker launcher with a stub `docker` first on PATH, so the dependency on a real `claude` (or another host binary, file or variable) is somewhere in the launcher path or the test's environment. Make the tests pass without any real `claude`, docker, login or the user's `~/.claude`: stub what the launcher needs, the way the existing `docker` stub works. Change the launcher only if it really depends on something a test can't supply, and say why in the review brief. Never skip or delete a test to get green; a skip is acceptable only for a check that truly needs a real binary, with the reason in the skip message. Also look at the two `landing-192` tests that flaked once under full-suite load in 205's run and passed alone. If the cause is the 5-second timeout under parallel load, say so in the report: task 200 owns test timeouts, so don't change `vitest.config.ts` here. Includes test changes and, only if the launcher changes, rebuilt generated libs, refreshed `.claude/scripts` mirrors (the user runs `pnpm refresh:runtime`) and a plugin patch bump.

## Acceptance criteria

- [ ] The real cause of the 8 worker-code-mode-cli-187 failures is named in the report
- [ ] Those tests pass in the sandbox and on a machine without `claude` on PATH, with no real docker, login or ~/.claude; none is deleted, and any skip states the binary it needs
- [ ] The landing-192 flake is diagnosed in the report (fixed here only if it is not the timeout task 200 owns)
- [ ] Full suite green apart from anything the report attributes to task 200; plugin patch bump, rebuilt libs and refreshed mirrors only if plugin code changed

## Touched surfaces

- apps/maestro/test/core/worker-code-mode-cli-187.test.ts
- possibly apps/maestro/src/core/worker-runtime.ts and its plugin-entry, generated libs, plugins/maestro/.claude-plugin/plugin.json (only if the launcher changes)
- parallel OK with 204 and 205; if it bumps plugin.json it merges after 204 and rebases; vitest.config.ts belongs to 200

## Blocked by

None — can start immediately

## Manager direction

Added before launch (user decision): deleting a failing test is allowed when it isn't important, meaning it duplicates coverage another test already gives or checks nothing a user would notice. This overrides "never skip or delete" above. Name each deleted test in the review brief, with the reason and the test that still covers it. Fix a test that guards real behaviour (Code Mode not bypassing the guardrails or approval gates, the launch command's model and token handling) rather than deleting it.
- Priority: task 204 is paused after its backend step and waits for this task to merge, so it can rebase onto a green suite before its test step. Keep the scope to the 187 tests and the landing-192 diagnosis; land as soon as it's done.
