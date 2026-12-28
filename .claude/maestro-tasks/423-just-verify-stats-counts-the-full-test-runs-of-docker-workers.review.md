# Task 423, direction review (round 1)

## Goal

`just verify-stats` counts a full test run that really executed in a Docker worker, and never counts a replay.

## Deviations

- None from the ticket. `scripts/with-verify-slot.mjs` changed by one line, which the ticket allows.

## Decisions

- **Cause:** Turborepo saves its cache in the main checkout, which a worker container mounts read-only. The tests run, the cache entry cannot be saved, and the recorder took "no new entry" to mean "cached". Reproduced on the Mac with a read-only cache folder; not observed in a real container.
- **New evidence:** the test log Turborepo writes in the run's own checkout. Two writes of that log at least 2 seconds apart mean the tests ran. A replay leaves it alone or restores it in one go.
- **Undecidable runs** are marked "cache unknown" and left out.
- **The 89 old Docker runs stay left out.** The summary now calls their mark unreliable. Their log lines hold only duration and core use, which the ticket says is not proof. The log file is not rewritten.

## Touches

- `scripts/verify-runs.mjs`
- `scripts/with-verify-slot.mjs`
- `apps/maestro/test/core/verify-runs.test.ts`

## Sibling impact

- 422: no shared file, either merge order.
- Docker workers on branches without this change keep writing old-style lines, which are named as unreliable.

## Questions

- Is it right to leave the 89 old Docker runs out? Docker figures then appear only after the next real Docker run with this change.

## Verified

- Uncommitted changes on top of `ad75c6b0`, branch `task-423`. Results are the builder's own.
- Type check and lint: pass.
- Affected tests: 212 passed, 3 skipped (they run only on Linux).
- The new tests failed before the change (3 failed) and pass after it.
- Not checked: Turborepo's log behaviour on Linux or on a Docker mount. The regression test uses folder permissions, not a read-only mount, and would fail if run as root.
- full verification left to the landing

## Fallback to human review

The task is in no epic (`maestro-epic.cjs of` printed nothing, exit 0), so no manager can check the direction. The user decides.
