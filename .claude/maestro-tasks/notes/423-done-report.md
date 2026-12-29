# 423 done report

## Result

A full test run that really executes in a Docker worker's situation (main checkout read-only) is now marked `ran` and counted by `just verify-stats`. Replays stay `cached`; undecidable runs are `cache unknown`; both are left out. Checked on the macOS host only, not in a real container.

## Cause of the wrong mark

- In a linked worktree, Turborepo saves its cache in the main checkout's `.turbo/cache`. A worker container mounts the main checkout read-only (`apps/maestro/src/core/worker-runtime.ts:829`). The tests run, no cache entry is saved, and the recorder read "success, no new entry" as `cached`.
- Evidence: reproduced on the host with turbo 2.11.7 and a read-only cache folder (`cache miss, executing`, `WARNING IO error: Permission denied (os error 13)`, exit 0, no entry saved). The reviewer reproduced the old mark separately.
- Related container evidence: `351-suite-red.md` records `Read-only file system (os error 30)` for `.turbo/cache`. There the folder was missing and turbo failed outright.
- Not confirmed: no successful run was observed in a live container.

## Rule

- `ran`: a new cache entry holding the test log, or a successful run whose test log (`apps/maestro/.turbo/turbo-test.log`) was written twice at least 2 s apart.
- `cached`: every cache folder writable or absent and no new entry; or a folder not writable and the log untouched, or rewritten in one go with the size of an existing entry.
- `cache unknown`: everything else, including failed runs.

## Runs already in the log

Named as unreliable in the summary, not counted. Their lines hold only duration and core use, which the ticket says is not proof. New lines carry `cacheRule: 2`. The log file is not rewritten.

## Checks

- Affected tests: 235 passed, 0 failed, 3 skipped (Linux only). Type check, lint, Prettier: pass.
- The container-situation test fails with the old scripts and passes with the new ones.
- full verification left to the landing

## Open check

- On the next real Docker worker run that has this change: the run is marked `ran` and `just verify-stats` shows Docker figures. Also check that one replayed Docker run is still `cached`.

## Doubts

- File dates on a Docker mount are untested. If one write showed two dates 2 s or more apart, a replay that restores the log could read as `ran`. No evidence that this happens.
- An unqueued second turbo test run in the same checkout during a replay could give a false `ran`.
- An executed test task under 2 s into a read-only cache is never `ran`; it is left out.
- The header comment in `scripts/verify-runs.mjs` says the log is written when the task ends; turbo also writes during the run. The rule is unaffected.
- The read-only-cache tests are skipped when run as root.
