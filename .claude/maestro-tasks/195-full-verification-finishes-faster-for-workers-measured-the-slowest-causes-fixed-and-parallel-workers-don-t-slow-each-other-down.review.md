# Review brief: task 195 (round 1, manager direction check)

## Goal

Make `just verify` faster for workers: measure first, fix the biggest causes, stop parallel workers starving each other, lose no coverage.

## Deviations

- The minute-long uncached lint and format check from worker logs did not reproduce on a quiet machine (lint 4 s, check 3 s, typecheck 4 s uncached, about 0.1 s cached). The test step is the real cost. ESLint and Prettier `--cache` were added anyway.
- The `epics-cli` and manager-review-protocol "150" timeouts were not edited. They came from git and script spawn cost and are removed by the git-shim fix below.
- Not measured: a full run outside the sandbox, and three unqueued parallel runs after the last test tweak.

## Decisions

- Root cause of the 177 sandbox timeouts: `/usr/bin/git` is an `xcrun` shim that cannot write its `xcrun_db` cache in the sandbox, so every git call pays the lookup again. `vitest.config.ts` puts the real developer-tools `bin` first on `PATH` on macOS. Unit test step: 247 s with 56 timeouts before, 77 s with 0 after (in the sandbox).
- The SubagentStop hook waits 3 s for a hand-back flush. It now honours `MAESTRO_HANDBACK_WAIT_MS`, and the suite sets it to 0. The three tests that exercise the wait set their own value. Plugin patch-bumped to 0.15.26.
- Fixed sleeps in the `epics-cli` `watch (176)` and `worker-settings` tests were shortened.
- `scripts/with-verify-slot.mjs`: `just test` and `just verify` queue for a machine-wide slot, 1 by default, `MAESTRO_VERIFY_SLOTS=0` disables it. It has no automated test yet.
- Test count is 4299 before and after: no test removed or skipped.

## Touches

`scripts/with-verify-slot.mjs` (new), root `package.json`, `apps/maestro/package.json`, `packages/ui/package.json`, `apps/maestro/vitest.config.ts`, `apps/maestro/test/setup-isolation.ts`, `epics-cli.test.ts`, `runtime-version-and-payload.test.ts`, `worker-settings.test.ts`, `plugins/maestro/scripts/maestro-subagent-log.js`, `plugins/maestro/.claude-plugin/plugin.json`. The timings report is at `.claude/maestro-tasks/195-verify-timings.md` in the worktree.

## Sibling impact

- The shared `plugin.json` version is 0.15.26. Merge order 192, 194, then this task, which rebases.
- `parity.test.ts` stays red until `! pnpm refresh:runtime` is run, because the `.claude/scripts` mirror of `maestro-subagent-log` is stale.
- `pnpm --filter maestro test` and raw `vitest` bypass the slot queue on purpose. The queue only coordinates workers that share one `os.tmpdir()`.

## Questions

- Is a machine-wide queue of 1 slot the right default for full runs? It serialises workers' verifies instead of letting them overlap.
- Is the macOS-only `PATH` change in the vitest config acceptable, given its gain is probably smaller outside the sandbox?
