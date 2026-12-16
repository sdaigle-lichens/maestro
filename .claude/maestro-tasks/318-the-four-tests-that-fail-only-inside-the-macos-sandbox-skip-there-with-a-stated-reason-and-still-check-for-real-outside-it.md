# The four tests that fail only inside the macOS sandbox skip there with a stated reason, and still check for real outside it

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Four tests in the maestro app go red when the suite runs inside the macOS sandbox (as an agent's `tested` run does) and pass outside it. This was confirmed on 2026-12-16 by the user running both files outside the sandbox in task 290's worktree: 36 passed, 1 skipped. The four tests are: run-script.test.ts, the 'every listed script: in-process equals a real process' case for maestro-sandbox-allow.cjs, where the two runs differ only in a spawnSync ENOENT message naming `node` in one and the full node path in the other; and three epic-doorbell-246-qa.test.ts tests that read the channel flag from the parent process's command line, which the sandbox hides ('Channel flag: UNKNOWN (the launch command could not be read)'). Test-only change: nothing under plugins/ changes and there is no version bump.

For each test, first establish the actual cause inside the sandbox. For run-script, find which side prints which node name, and why. If the in-process runner (runScript) diverges from a real process in a way that is not the sandbox's doing, fix the runner or the `real` helper instead of hiding it, because catching that kind of divergence is the test's whole job. Only when the difference is the sandbox's own doing does the test detect that condition and skip with a reason that names the sandbox. That means detecting the condition itself (for example, the parent command line cannot be read, or the node lookup differs), not merely noticing that some sandbox variable is set. Never loosen an assertion: outside the sandbox, every one of the four still runs and checks exactly what it checks today. The tests these four protect matter: run-script enforces the runScript contract (apps/maestro/CLAUDE.md), and the doorbell tests guard the manager's channel-flag detection.

**Amendment (2026-12-16, from task 292's report r244): three landing-212 tests.** Three more tests fail in an environment where git has no author identity (seen in 292's Docker worker, base commit 5861f6ca too): `apps/maestro/test/core/landing-212.test.ts` merge-plan tests fail with "merge REFUSED, could not commit the bookkeeping (Author identity unknown)". The test's own `git` helper passes `-c user.email -c user.name`, but the merge code it exercises runs its own git commit without them. These are not a sandbox skip: they must pass in every environment, including a Docker worker's `tested` run. Give the test repos their identity in a way the code under test also sees (for example repo-local config or GIT_AUTHOR_*/GIT_COMMITTER_* env in the fixture), and assert nothing weaker. If the cause turns out to be the product (the merge path should not need a global identity), say so in the done report and stop for the manager before changing product code.

## Acceptance criteria

- [ ] (Amendment) The three landing-212 merge-plan tests pass when git has no global user.name/user.email (check with HOME or GIT_CONFIG_GLOBAL pointing at an empty config), and still pass on a normal host; no assertion is loosened.

- [ ] Inside the sandbox (an agent's run of these two files), the four tests are skipped with a reason naming the sandbox condition, and the two files report no failure.
- [ ] Outside the sandbox, all four run and pass, with the same assertions as before. The done report lists that as a host check for the user to run: the two files with vitest, outside the sandbox.
- [ ] The done report states the root cause found for the run-script difference. If it was a runner divergence rather than the sandbox, the runner is fixed and the test is not skipped.
- [ ] A deliberate change to a script's error text still fails the run-script comparison outside the sandbox.
- [ ] The rest of both files is unchanged and green.
- [ ] Full verification green at the landing, apart from failures unrelated to these files, which are named.

## Touched surfaces

- apps/maestro/test/core/run-script.test.ts
- apps/maestro/test/core/epic-doorbell-246-qa.test.ts
- possibly apps/maestro/test/helpers/run-script.ts, or a small shared test helper that detects the sandbox condition (owned by this task)
- apps/maestro/test/core/landing-212.test.ts (amendment)
- parallel OK with 290 and 292: no shared files

## Blocked by

None — can start immediately
