# 195 verify timings

Measured on one 8-core macOS machine, inside the agent sandbox, load average 1-3 at the start of each
measurement. Unit project only (`vitest run --project unit`, 215 files, 4299 tests).

## Baseline (before)

| Step | Uncached (`turbo run X --force`) | Cached (turbo hit) |
| ---- | -------------------------------- | ------------------ |
| lint (4 packages) | 4 s | 0.1 s |
| root eslint (`plugins/maestro/scripts`) | 0.4 s | n/a |
| check (prettier, packages) | 3 s | 0.1 s |
| root prettier (`plugins`) | 0.6 s | n/a |
| typecheck | 4 s | 0.1 s |
| **test** | **247 s wall, 56 tests failed (all 5 s timeouts)** | |

On a quiet machine lint, check and typecheck are already cheap and turbo already caches all four tasks
(`outputs: []` still caches the pass). The minute-long uncached lint/check in worker logs was seen under
load from other workers; it is not reproducible here and was not the cost to fix. The test step is the
cost: 3-8 minutes in worker logs, 247 s here with 56 spurious timeouts.

Slowest test files (wall time per file in that baseline run, 8 files running side by side, so inflated):
landing-192-qa 134 s, landing-192-r3 104 s, landing-guards-173 85 s, landing-192-r2 81 s,
landing-guards-170 69 s, interim-stop-160-qa 66 s, epic-boundary-cli 59 s, session-end-resumable-159 58 s.
The 56 failures were in 31 files, almost all landing-* and worktree-* files (every test there makes dozens
of `git` calls).

## Causes found

1. **The xcrun git shim (sandbox effect).** On macOS `/usr/bin/git` is an `xcrun` shim. Inside the sandbox
   it cannot write its `xcrun_db` cache (`couldn't create cache file ... xcrun_db-XXXX (errno=1)`), so
   every git call, from the tests and from the scripts they run, pays the lookup again and prints the
   error. Measured per call: shim 19 ms vs real git 5 ms; with thousands of spawns that is the whole
   landing-*/worktree-* slowdown, and it grows under load. This is the epic coordinator's "177 timeouts with
   `xcrun_db` errors" lead: confirmed as a sandbox effect, and fixable in test config (below). Setting
   `DEVELOPER_DIR` alone does not help; putting the real developer-tools `bin` first on `PATH` does.
2. **Real waits inside the product code.** The SubagentStop hook (`maestro-subagent-log.js`) waits up to
   3 s for an agent's hand-back to be flushed to its transcript; every interim-stop test (about 95 tests in
   9 `interim-*` files) spent the whole 3 s per stop, and several stops per test.
3. **Fixed sleeps in tests.** `epics-cli` `watch (176)` ran three watchers with `--for 1` (3 s of pure
   waiting plus ~15 spawns) and the arrival test ran `--for 3`; `worker-settings` held a lock 3 x 1.5 s.
4. **Parallel runs starve each other.** Three unqueued full runs at once: 221 s wall and 13-14 failed
   tests each, all 5-8 s timeouts (landing-192-r7, worker-prune-docker-180, ...).
5. The `manager-review-protocol` "150: a redirect re-runs..." test and two other epics-cli tests timed out
   only in the loaded full run; they pass alone. Their cost is the git spawns (cause 1) and about 20 script
   spawns each, so cause 1 removes it. They were not changed.

## Fixes

- `apps/maestro/vitest.config.ts`: on macOS, put the real developer-tools `bin` (from `DEVELOPER_DIR` or
  `xcode-select -p`) first on `PATH` when it holds a `git`, so the shim is skipped; workers inherit it. No-op
  elsewhere or when the tools are not found.
- `plugins/maestro/scripts/maestro-subagent-log.js`: `MAESTRO_HANDBACK_WAIT_MS` overrides the hand-back
  flush wait (unset keeps 3000). `plugin.json` patch-bumped 0.15.25 -> 0.15.26.
  `apps/maestro/test/setup-isolation.ts` sets it to `0` for the suite. The three tests that really
  exercise the wait (`runtime-version-and-payload`: late flush x2, cap) restore the default or an explicit
  value around the hook run (`withHandbackWait`); the cap test now uses a 1000 ms cap instead of 3000 ms.
  The `HEAD ...` tests in `interim-stop-160-*` run the pre-change script from git and keep the 3 s wait
  (about 6 tests, explicit 40 s timeouts).
- `epics-cli.test.ts`: watch runs use `--for 0.3 --interval 0.1` (fractional seconds are already
  supported; the watcher polls once at start); the arrival test uses `--for 1.5`, 300 ms delay. The arrival
  test stays correct if the watcher starts late (the report is then already there at its first poll).
- `worker-settings.test.ts`: lock holders hold 400 ms instead of 1500 ms; the log order assertion still proves
  no overlap.
- `scripts/with-verify-slot.mjs` + root `package.json`: `pnpm test` and `pnpm verify` (so `just test` and
  `just verify`) run the turbo test step through a machine-wide queue (a directory under `os.tmpdir()`,
  touched every 5 s, taken over when untouched for 30 s). `MAESTRO_VERIFY_SLOTS` (default 1) sets how many full
  runs go at once; `0` turns it off. Two workers verifying at once now run one after the other at full speed
  instead of both slowing into timeouts.
- ESLint and Prettier `--cache` (cache under `node_modules/.cache`) in `apps/maestro` and `packages/ui`
  `lint`/`check`. Turbo already caches whole tasks; this only speeds an uncached run after a small edit.

No test removed or skipped; lint, check and typecheck commands cover the same files.

## After

| Measurement | Before | After |
| ----------- | ------ | ----- |
| test step, uncached (`vitest run --project unit`, in sandbox) | 247 s, 56 failed | **77 s, 0 failed** (except `parity`, below) |
| `turbo run test --force` through the slot | n/a | 77 s |
| `xcrun_db` error lines in the test output | thousands | 0 |
| lint / check / typecheck uncached | 4 / 3 / 4 s | 3 / 3 / 1 s (noise; they were not slow) |
| lint / check / typecheck cached | 0.1 s each | 0.1 s each |
| tests over 2 s | 95 (after the git fix only) | 8 |
| slowest single test | 9.4 s (interim-stop-160) | 4.7 s (a `HEAD ...` test, explicit 40 s timeout) |
| 3 full runs at once, no queue | 221 s, 13-14 failed each (timeouts) | 229 s, 4 failed files (10-11 timeouts) each |
| 3 full runs at once, through the slot | n/a | 78.5 s, 158.2 s (waited ~80 s), 236.6 s (waited ~158 s); all 216 files pass, 0 timeouts |

Before baseline caveat: the before tree's uncached run had 87 failures, all 5 s timeouts, under load from the
other parallel runs; its 247-248 s wall is not a clean baseline. The after numbers above are from the same
machine and command; the after uncached single run is 80 s with only parity failing (before parity was fixed).

Queue cost versus saving (3 runs, 4 steps of work each measured as the full `turbo run test`):
- Unqueued: 3 runs finish together at ~229 s, each with timeouts, so 3 runs cost ~229 s wall and produce 12 failing files in total.
- Queued: the runs finish at 78, 158 and 237 s. Summed wait is ~238 s (run B 80 s, run C 158 s), and the last run ends at 237 s, 8 s later than the unqueued batch.
- So the queue does not save wall time for a batch of three; it trades ~8 s of batch time for zero failures and removes the need to rerun. Per-run useful work is ~78 s either way, so throughput matches.

Test-count check: 4299 tests before and after.

## Open items

- `test/core/parity.test.ts` was red until the user ran
  `! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-195 refresh:runtime` (the worktree mirror of
  `maestro-subagent-log.js` was stale). It is 44/44 green in the worktree now.
- Not measured: outside the sandbox (the cached `xcrun_db` makes the shim cheaper there, so the gain from
  the PATH change is smaller; the other fixes are environment independent).
- The queue only coordinates processes that share one `os.tmpdir()`. Workers that run with different
  `TMPDIR` values do not see each other's slot.
- `pnpm --filter maestro test` and a raw `vitest` call bypass the queue on purpose.
- Unexplained: one unit JSON run reported "2 failed suites against 1 failed test". Not reproduced. Most likely
  `parity.test.ts` failing before the refresh above (its suite counted as a second failure); all 216 files pass now.
- The 1-slot queue is throughput-neutral: 3 runs took 237 s queued against 229 s unqueued. It exists to remove
  spurious timeouts, not to save wall time.
- Remaining 2-3 s tests (landing-192 lock wait, session-heartbeat, the `HEAD` ones) are real waits and were
  left; none is near 5 s.
