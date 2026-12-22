# Report r292: 391-a-running-docker-worker-s-done-post-mortem-add-and-unreachable-marking-succeed-after-the-host-changes-its-task-file-the-tracker-or-the-post-mortem-list.md

- Task: 391-a-running-docker-worker-s-done-post-mortem-add-and-unreachable-marking-succeed-after-the-host-changes-its-task-file-the-tracker-or-the-post-mortem-list.md
- Written: 2026-12-22T13:25:28.710Z
- From session: token-saving-391

# Done report — task 391

## Outcome
Done. A running Docker worker's `done` (after a manager answer into its task file, or after the host rewrote status.json for another task), `post-mortem-add` (after post-mortem.json changed) and `approval-request --unreachable` now succeed from a stale container with no restart. Method (accepted variant at m047): each stamp in `.stamps/` carries a copy of the text it names; `readCurrentShared` reads it only when its sha256 gives the stamp's name. Missing, forged, mismatched, oversized (>16 MiB), multi-link, symlinked or duplicated copies refuse with "out of date in this container" and write nothing. A changed `## Blocked by` still refuses; only the `--unreachable` caller of updateState reads the copy. Manager answers stay in the task file.

## Commit
4b1b9fdaa13c7b4813c663a4450083e6df5a786a on task-391 (28 files).

## Verified on it
- just typecheck: pass
- vitest, 17 affected files incl. parity.test.ts (after the host ran refresh:runtime) and the new stale-copy-391.test.ts: 345/345 pass
- cold review SUCCESS; test step SUCCESS (20 files, 401 pass, 1 skipped); reviewer SUCCESS (round 2, after a comment-only fix)
- full verification left to the landing

## m047 point 1 (done after host sync / mark-merged / land-result / sibling merge)
Tested in stale-copy-391.test.ts for sync, mark-merged of a sibling and land-result of a sibling: done succeeds and keeps the host's entry. A sibling merge through the real docker-merge git path is not tested (needs a real host worktree merge); its tracker write is the mark-merged path, covered, and stampExisting upgrades an older empty stamp with the copy.

## m047 point 2 (every reader of .stamps/ with non-empty stamps)
Checked three times independently (cold reviewer, test, reviewer) by grepping `.stamps`, `STAMP_DIR` and `stamps/` across apps/maestro/src, apps/maestro/test/helpers, plugins/maestro/scripts and plugins/maestro/skills, then reading each hit:
- apps/maestro/src/core/shared-stamp.ts `stampsOf`: lists names, lstat per entry (symlink, regular file, nlink); never reads content.
- shared-stamp.ts `isFreshShared` and pruning: by name only.
- shared-stamp.ts `stampHolds` (new): nlink and size only.
- shared-stamp.ts `stampCopy` (new): the only content reader; 16 MiB cap, accepted only when the hash matches the name.
- plugins/maestro/scripts/lib/maestro-tasks.cjs `stampsOf` and `isFreshShared`: names only; the copy read goes through the bundled readCurrentShared.
No other reader exists. Covered by shared-stamp-191 and the stale-copy-391 fail-closed cases.

## p098
Does not reproduce through the normal flow: docker-merge merges in the main checkout and never commits on the task branch or in the worker's worktree; the merge turn's merge runs inside the container in the worker's own worktree. It was specific to the hand-run host git steps of p097. No wording added. (Reasoned from code; no docker CLI in the container for a live run.)

## --resume wording
runtime-instructions.ts, containerized-worker.md and docker-workers.md now name --resume only for: sync, mark-merged, land-result, the task-file post-mortem, other epic state writes, a hand-edited task file not yet synced, and a host plugin from before 391.

## Stale-container rule text for the workers-and-landing skill (for the later skill task)
> **A stale container reads a stamp's copy (`391`).** Every stamp in `.stamps/` carries the text it names. In a container whose view is stale, `readCurrentShared` reads the one stamp's copy, only when its sha256 gives the stamp's name. So `done` (the tracker and its own task file), `report`'s tracker read, `post-mortem-add` and `approval-request --unreachable` (under the epic lock) work from the host's latest text with no restart. No stamp copy, several stamps, an empty older stamp, or a mismatched or oversized copy refuses with `out of date in this container` and writes nothing. The other writers still refuse. `--resume` is now needed only for `sync`, `mark-merged`, `land-result`, the task-file `post-mortem`, other epic state writes, a task file edited by hand and not yet synced, or a host plugin from before 391.

## Owed
- plugins/maestro/.claude-plugin/plugin.json patch bump in the merge turn (project rule).
- The task-queue concept skill's code-graph stamp (.claude/skills/task-queue/sub-concepts/task-files.md was edited): code-graph.cjs is missing in the container, so `skills stamp` could not run; run it on the host.

## Findings (non-blocking)
- markDone in a container reads the tracker copy and writes it back without a lock: same window as before 391.
- stampHolds compares size only: a same-size wrong copy at the current name stays and stampCopy refuses until the next write (fails closed).
- Stamps now hold full copies of every task file, status.json and state.json (about double that disk use on the host).

## Post-mortem
Recorded on the host by the manager: p111 (worker image lacks code-graph), p112 (builder leaves stale comments).

## Suggested ticket changes
- A follow-up to add the code-graph plugin to the worker image (p111).
