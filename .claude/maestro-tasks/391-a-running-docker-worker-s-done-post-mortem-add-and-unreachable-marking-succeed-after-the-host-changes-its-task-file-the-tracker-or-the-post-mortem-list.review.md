# Manager review — task 391, round 1

## Goal
A running Docker worker's `done`, `post-mortem-add` and `approval-request --unreachable` succeed after the host replaced the task file, status.json or post-mortem.json by rename, with no restart, failing closed otherwise.

## Deviations
- The method is a narrower variant of 385's: instead of a separate per-entry file, each existing stamp in `.stamps/` now carries a copy of the text it names. A stale container reads that copy only when its sha256 matches the stamp's name. Same fail-closed property (forged, missing, mismatched, several stamps, oversized, multi-link → refuse, write nothing).
- Implementation round is PARTIAL: 6 existing tests that pin the old refusal still need updating, and the rename-based / fail-closed tests are left to @test. Parity test fails until `pnpm refresh:runtime` runs on the host.

## Decisions
- Manager answers stay in the task file (decision 250); a resumed worker reads them there unchanged.
- A changed `## Blocked by` still refuses.
- Only the `--unreachable` caller of `updateState` reads the copy; other epic state writes still refuse.
- p098: does not reproduce through the normal flow (docker-merge merges in the main checkout; the merge turn merges inside the container's own worktree). It came from the hand-run host steps of p097. No wording added. (No docker CLI in the container: reasoned from code, not a live run.)
- `--resume` wording narrowed to: sync, mark-merged, land-result, task-file post-mortem, other epic state writes, a hand-edited unsynced task file, a host plugin older than 391.

## Touches
shared-stamp.ts (readCurrentShared), tasks.ts + hand-written maestro-tasks.cjs, epics.ts, plugin-entries/maestro-session.ts, runtime-instructions.ts, generated libs, maestro-manager references containerized-worker.md and docker-workers.md.

## Sibling impact
Merge order 1 of the batch. Stamps grow (they hold a copy of the stamped text); anything else that reads `.stamps/` must tolerate non-empty stamp files. The workers-and-landing skill text is delivered in the done report, not edited here.

## Questions
- Is "copy inside the stamp" an acceptable variant of 385's "separate per-entry file", or do you want a separate file?
