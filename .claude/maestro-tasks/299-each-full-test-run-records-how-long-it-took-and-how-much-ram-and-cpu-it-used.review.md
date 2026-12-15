# 299 — manager review (direction), round 1

## Goal

Every run through scripts/with-verify-slot.mjs appends one JSON line to a shared, git-ignored log in the main checkout; `just verify-stats` summarises valid runs by environment and command. Measuring only; nothing about queueing changes.

## Deviations

- Cache result does NOT use TURBO_RUN_SUMMARY: a probe showed it prints a `Summary:` line (TURBO_LOG_FILE prints one too), which breaks "changes nothing in the visible output". Instead the script compares Turborepo's local cache artifacts before/after: a new artifact listing apps/maestro/.turbo/turbo-test.log = "ran"; none and success = "cached"; unreadable cache or a failed run = "cache unknown"; a non-turbo command = "not cached" (counts).
- Runs that never started their command (refused as duplicate, exit 75; interrupted while still waiting) write no line. Runs interrupted after the command started are recorded and marked.
- The Linux RAM/CPU path was not exercised: the worker is on a macOS host and Docker/Linux is not reachable from its sandbox. The sampling overhead on Linux is therefore not measured yet; each line records its own (`overhead.samplingMs`, `overhead.samples`), so a Docker worker's landing run will supply it.

## Decisions

- Log: `<main checkout>/.claude/logs/verify-runs.jsonl`, beside `verify-slots/`, never inside it (SLOTS=0 still never touches the queue folder). Refuses symlinks, one append write per line, rotates to `.old` at 1 MiB, read back as untrusted (summary re-checks every line rather than trusting a stored "counted" mark).
- Peak RAM: summed RSS of the run's process tree every 500 ms (+ one sample right after start), same method host and Docker. RSS over-counts shared pages: an upper bound, the safe side for "does a second run fit". PSS not tried (no Linux reachable).
- Average cores: reaped children's cutime/cstime from /proc/self/stat, start and end, divided by duration.
- `cgroupMemoryPeakMb` as an extra labelled field only. Unknown is the string "unknown", never 0. macOS host: duration recorded, RAM/CPU unknown.
- Line written after the turn is released; any measure/write failure only prints a notice.

## Touches

- scripts/with-verify-slot.mjs, new scripts/verify-runs.mjs
- root justfile (`verify-stats`)
- apps/maestro/test/core/verify-slot.test.ts (fixture copies the new module; new tests come in the @test step)
- Docs (test-maestro hook-script-tests.md) come in the @scribe step. No file under plugins/.

## Sibling impact

- 298 (parallel OK): no shared files.
- Later "one queue for all projects" / "start only when it fits" steps will read this log's format.

## Questions

- Is the cache-artifact comparison acceptable in place of TURBO_RUN_SUMMARY, given the ticket named the latter only as an unverified assumption?
- Is leaving never-started runs (duplicate refusal, interrupted while waiting) out of the log acceptable?

Manager verdict m062: on-track (both deviations accepted).

# Commit request (task-299, on top of dc9cab2a)

## Did

- @backend: scripts/verify-runs.mjs (new) + with-verify-slot.mjs record one JSON line per run in `<main>/.claude/logs/verify-runs.jsonl`; root justfile `just verify-stats`. One fix loop: a first run with no turbo cache folder read "cache unknown", now "ran".
- @test: apps/maestro/test/core/verify-runs.test.ts (new, 57 tests incl. 3 Linux-only skipped here); verify-slot.test.ts fixture copies the new module.
- @reviewer: SUCCESS, non-blocking warnings (a command that cannot start writes an exit-127 failed line, excluded from the summary; tiny rotation race; host/Docker bind-mount appends could interleave a line, which then reads as unreadable).
- @scribe: hook-script-tests.md section "Full-run figures in the log (299)"; `just verify-stats` added to .claude/rules/use-just-commands.md.

## Files to stage (7)

.claude/rules/use-just-commands.md, apps/maestro/.claude/skills/test-maestro/references/hook-script-tests.md, apps/maestro/test/core/verify-slot.test.ts, apps/maestro/test/core/verify-runs.test.ts, justfile, scripts/with-verify-slot.mjs, scripts/verify-runs.mjs. Nothing under plugins/.

## Verified

Uncommitted tree on dc9cab2a: `vitest run test/core/verify-runs.test.ts test/core/verify-slot.test.ts` 87 passed, 3 skipped (Linux-only), 0 failed; maestro typecheck, lint, Prettier pass. Full verification left to the landing (the `tested` run in the merge turn). Linux RAM/CPU path not yet exercised anywhere.

## Proposed commit message

feat(verify): record duration, RAM and CPU of each full test run (299)

Every run through scripts/with-verify-slot.mjs appends one JSON line to a
shared, git-ignored log in the main checkout; `just verify-stats` summarises
valid runs by environment and command.

# Merge request (task-299 at 2d95ee92 into main)

Commit approved (recorded) and made: 2d95ee920169973d813dad88e088b2ebe6b37dce. Branch is 4 commits behind main, merges clean. The host `merge` runs the full verification on the merged result.

## Merge plan (from merge-plan, run as printed)

1. set-aside: stash the main checkout's local `.claude/maestro.json` change (differs from task-299's copy) as `maestro-merge-task-299`.
2. merge: `maestro-task-status.cjs merge 299-...md` (--no-ff, removes the worktree, deletes task-299, records the landing, runs verify).
3. restore-stash: pop `maestro-merge-task-299` back onto `.claude/maestro.json`.

Bookkeeping paths (epic inbox m062/m063/r222/r223, EPIC.md, state.json, status.json, 289 and 299 review files) are committed by the merge itself.
