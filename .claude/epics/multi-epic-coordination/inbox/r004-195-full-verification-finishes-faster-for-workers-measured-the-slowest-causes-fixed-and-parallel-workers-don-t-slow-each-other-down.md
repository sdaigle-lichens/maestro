# Report r004: 195-full-verification-finishes-faster-for-workers-measured-the-slowest-causes-fixed-and-parallel-workers-don-t-slow-each-other-down.md

- Task: 195-full-verification-finishes-faster-for-workers-measured-the-slowest-causes-fixed-and-parallel-workers-don-t-slow-each-other-down.md
- Written: 2026-11-30T01:07:53.463Z
- From session: multi-epic-coordination-195

# Report: task 195, full verification faster for workers

## Outcome

Done and committed on branch `task-195` as `9ee8e53` (one commit on top of `main` at `11a81f6`; rebase was a no-op). Not merged yet: the merge needs the user's approval.

## Verified

Commit `9ee8e53`: `just verify` exit 0, test files 216/216 passed, tests 4311 passed + 5 pre-existing skips (4316; was 4299, +13 verify-slot tests, +4 hand-back wait edge tests; none removed or skipped). parity.test.ts 44/44. Lint, check and typecheck were turbo cache hits and the test step looks like a cache replay of the identical tree QA ran green (uncached test step in QA's run: 79.9 s), so this is not a clean uncached pass of every step.

## Findings

- Root cause of the 177 sandbox timeouts: `/usr/bin/git` on macOS is an `xcrun` shim that cannot write its `xcrun_db` cache in the sandbox, so every git call paid the lookup again (about 19 ms per call vs 5 ms). `vitest.config.ts` now puts the real developer-tools bin first on PATH on macOS. Test PATH only, nothing ships.
- The SubagentStop hook waited 3 s for a hand-back to flush, in about 95 tests. It honours `MAESTRO_HANDBACK_WAIT_MS` now (suite sets 0; the late-flush and cap tests set their own); the plugin default is unchanged. plugin.json 0.15.25 -> 0.15.26.
- Fixed sleeps shortened in the epics-cli watch (176) and worker-settings tests; assertions unchanged. The epics-cli and manager-review-protocol "150" timeouts came from git and script spawn cost and went away with the shim fix; those tests were not edited.
- `scripts/with-verify-slot.mjs`: `just test` and `just verify` queue for a machine-wide slot (`MAESTRO_VERIFY_SLOTS`, default 1, 0 disables). 13 real-process tests.
- ESLint and Prettier `--cache` added in apps/maestro and packages/ui.

## Timings (sandbox, one 8-core macOS machine; full table in the report file in the commit, `.claude/maestro-tasks/195-verify-timings.md`)

- Uncached test step, single run: 247-248 s with 56-87 timeouts before; 79.9 s with 0 failures after. The before baseline was taken under load and is not clean; not re-run on a quiet machine.
- Three parallel runs without the queue: about 229 s each, 4 failed files and 10-11 timeouts per run. Through the queue: 78.5 / 158.2 / 236.6 s, 0 failures. The queue is throughput-neutral (237 s vs 229 s for the batch; summed wait about 238 s): it removes spurious failures and reruns, not wall time.
- Lint / check / typecheck uncached were already cheap here (about 4 / 3 / 4 s); cached about 0.1 s. The minute-long uncached lint and format check from worker logs did not reproduce.

## Not measured, caveats

- A full run outside the sandbox was not measured; the PATH gain is probably smaller there.
- The queue only coordinates workers sharing one `os.tmpdir()`; `pnpm --filter maestro test` and raw vitest bypass it on purpose.
- Theoretical double-take race when two waiters both see a stale slot; worst case is the old unqueued behaviour.
- The earlier "2 failed suites against 1 failed test" in the unit JSON was never explained (likely parity before the refresh; not reproducible).

## Post-mortem

None written: no major review fix or mid-task refactor. Friction only: the test agent's hand-back calls were refused while its background runs were going, and the worktree's index lock is sandbox-blocked, so the commit was run by the user from a script.

## Suggested ticket changes

- 196 waits for this task and rebases on plugin 0.15.26.
- After merge, the user should run `! pnpm refresh:runtime` on main only if the merge reports parity drift.
