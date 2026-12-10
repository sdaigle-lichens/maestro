# Review 282: removing a finished task's checkout frees its disk space

## Goal
Landing cleanup frees disk: ignored files deleted before the worktree is removed (only after a clean check); image prune after a successful rebuild; worker-modules left-behind path found and fixed; `.git/config.lock` detected and explained.

## Deviations
- Point 3 root cause is **not confirmed** for the reported run (its folders cannot be inspected). Two verified gaps were fixed: a worker of a task outside every epic is never recorded, so `finish-worker` cannot name it; and `remove-worker` dropped the record but left the folder.
- Folders created before this change carry no task mark, so landing will not find them.
- Docs (task-queue, maestro-architecture) are left for @scribe.

## Decisions
- (1) `cleanUpTaskCheckout`: `git status --porcelain` empty, then `git clean -ffdXq`, then `git worktree remove`. A dirty worktree is untouched, with the existing note.
- (2) After a successful image build, the existing `pruneCommand(false,false,false)` runs under the prune lock, after the build lock is released. The build cache is never pruned; the output names `prune --build-cache`.
- (3) The launcher writes a `.maestro-task` mark in the modules folder. Landing calls `removeLandedTaskModules`, which skips workers still recorded (`finish-worker` keeps those). `removeWorker` removes the folder through the existing `removeWorkerModules`. No second deletion path.
- (4) `configLockProblem` runs first in `sync`, `worktree`, `merge` and `mark-merged`. It reports only a regular, empty, read-only file, prints `rm -f` for the user and never deletes it. Manager evidence (third occurrence, 15:30:56 local) goes in the done report.
- Plugin version bumped 0.16.49 to 0.16.50; libs regenerated.

## Touches
- plugins/maestro/scripts/maestro-task-status.cjs (cleanUpTaskCheckout, deleteIgnoredFiles, configLockProblem)
- plugins/maestro/scripts/maestro-worker-runtime.cjs
- apps/maestro/src/core/worker-runtime.ts, epics.ts, and the plugin-entries/maestro-epic.ts and maestro-worker-runtime.ts bundles
- tests: landing-cleanup-282.test.ts (new), worker-runtime-cli.test.ts

## Sibling impact
Task 212 also edits maestro-task-status.cjs; whoever merges second rebases, runs refresh:runtime and takes the next patch version.

## Questions
None. Not verified: refresh:runtime has not run (host-side), so 3 mirror/parity tests are red until it does; the test step owns the full-suite result.
