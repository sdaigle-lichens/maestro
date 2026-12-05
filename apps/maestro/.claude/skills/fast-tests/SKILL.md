---
name: fast-tests
description: "Keeps the apps/maestro test suite fast: write tests that test logic in-process and spawn each script only to prove it runs, and speed up slow tests in the files a task touches. Use when writing, extending or refactoring tests under apps/maestro/test, or when a test file or the suite is slow."
---

# Fast tests

The `apps/maestro` unit suite has about 5,000 tests and takes about 75 s of wall time. That is after
task 214 cut it down from 190 s. Every test you add either keeps it there or slowly undoes that
work. Apply this to every test you write, and to the slow tests in the files your task already
touches.

## Where the time goes

Measured on 2026-12-01: setting up a test project is cheap (git init 7 ms, runtime install 26 ms,
first commit 51 ms). **Starting a process is expensive**: about 50 ms per Node process on a quiet
machine, and much more under the parallel suite. A test that spawns a hook script three times costs
more than a hundred in-process assertions. So the main lever is the number of processes, not how
much fixture setup you share.

## Rules for a new test

1. **Test decisions and edge cases in-process.** Import the TypeScript function from `src/core/`
   and call it. Every branch, malformed input and boundary case goes here.
2. **Spawn each script once or twice, no more.** A spawned run proves that the installed copy
   starts, reads its stdin or arguments and is wired up. It is not where the edge cases go. Leave
   one happy-path run, plus at most one failure run when the exit code or stderr is part of the
   contract.
3. **No logic in-process yet? Add a seam rather than a spawn.** Pull the decision out into a
   function, and inject the side effect as a parameter: a runner, a clock, a timeout. Task 214's
   `runPrune` in `src/core/worker-prune.ts` takes an injected docker runner. Trap: a seam in a
   module under `src/core/plugin-entries/`'s import graph changes the generated plugin libs. Run
   `just plugin-libs` and `pnpm refresh:runtime` (in a sandbox, hand the user
   `! pnpm refresh:runtime`), and bump the maestro plugin's **patch** version.
4. **A fake CLI is a `sh` script, not a Node script.** A fake `docker`/`git`/`gh` written in Node
   starts a Node process on every call. That made `worker-prune-docker-180` take 51 s.
5. **Make waits configurable and short in tests.** Lock waits, polls and retries take a timeout
   option. Never `sleep` for a fixed time to let something happen. A 1.7 s lock wait in one landing
   test was a whole file's worth of runtime.
6. **Don't multiply spawned runs across a matrix.** "3 reasons × 2 script copies × every case"
   through real hooks made `session-end-resumable-159` take 79 s. Test the matrix in-process, and
   spawn one run per script copy and per class of reason.
7. **Share setup that really costs something, and only that.** `beforeAll` for a fixture several
   tests only read. Keep `beforeEach` when a test writes to the fixture: shared mutable state is
   worse than a few milliseconds.
8. **Add to an existing file on the same subject** rather than creating `<subject>-rN.test.ts`. A
   new file pays the setup again. The `landing-192-r2…r7` files were merged for that reason.

Real conditions still apply: in-process means calling the real function against a real temp project
on disk, not mocking the filesystem or git. The spawn conventions (pin or delete `HOME` and
`CLAUDE_CODE_SESSION_ID` per spawn, where fixtures may live) are in `test-maestro-desktop`.

## Refactoring existing tests

If a slow test sits in a file your task already touches, you may speed it up. The limits:

- **Only files the task touches.** A file you'd have no other reason to open is not yours to
  rewrite. Name it in your report as a candidate for a new task (`/to-maestro-tasks`) instead.
- **Never lose an assertion.** Move a behaviour check in-process, or keep it spawned. Don't delete
  it. Merging exact duplicates is fine; dropping a "minor" test needs the user's go-ahead.
- **Every script the file covers is still spawned by at least one test** after the change.
- **Measure before and after, the same way**, and put both in your report.

## Measuring

One file, wall time:

```bash
pnpm --filter maestro exec vitest run --project unit test/core/<file>.test.ts --reporter=json --outputFile=/tmp/claude-$(id -u)/vitest-<file>.json
```

The JSON gives per-test `duration` and each file's start and end times. The slowest tests are where
to look first. For the whole suite, run the same command without the file path. The baseline in
`apps/maestro/CLAUDE.md` (75 s wall, 490 s summed across files) was measured this way. If your
change moves the suite time noticeably, update that line.

## Report

Add a line to your report: the files you added tests to, how many spawned runs each new test makes,
and for any file you refactored, its before and after time. List the slow files you saw but did not
touch.
