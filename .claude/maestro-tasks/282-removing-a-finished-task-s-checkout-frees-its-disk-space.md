# Removing a finished task's checkout frees its disk space

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

In a Rust project, finished tasks left orphan worktree folders each holding a 20-35 GB target/ directory, plus per-worker container node_modules and old worker images, which filled a 460 GB disk and stopped Docker after about five workers in a day.

Wanted: (1) When a task's checkout is cleaned up after landing, first check the worktree has no tracked or untracked changes left (the same check git worktree remove makes), then delete all its git-ignored files, then remove the worktree. A removal that then fails half-way (for example the sandbox refusing .git/worktrees) leaves almost nothing on disk. A worktree that fails the check is left untouched, ignored files included, with the existing note. (2) After a successful worker image rebuild, run this project's existing image prune automatically (superseded images and stopped containers only; never an image a running container uses). It does not prune the build cache, which is shared by every project on the machine; the rebuild output names the prune --build-cache command instead. (3) A finished Docker worker's container node_modules folder (~/.cache/maestro/worker-modules/<project>/<worker>) is already removed by finish-worker. Find out why it stayed behind in the reported run (assumed, unverified: finish-worker was never run for those workers, or the task landed through a path that does not reach it) and fix that path without adding a second, competing deletion; record the finding in the done report.

Includes code in the task-status script and the worker runtime, tests, the plugin version bump (patch), regenerated libs, refresh:runtime mirrors, the parity test, and docs describing landing cleanup and image pruning.

## Acceptance criteria

- [ ] Cleaning up a landed task's checkout deletes its ignored files before git worktree remove, only after confirming no tracked or untracked changes remain; a worktree with changes is left untouched (tests)
- [ ] A successful worker image rebuild runs the project's image prune automatically, never touches the shared build cache, and names the build-cache prune command in its output (tests)
- [ ] Why worker-modules stayed behind is found and recorded, and that path now removes it through the existing removal (tests)
- [ ] The full suite is green; plugin version bumped (patch), libs regenerated, refresh:runtime run, the parity test passes, and the docs describing landing cleanup and image pruning are updated

## Touched surfaces

- plugins/maestro/scripts/maestro-task-status.cjs (cleanUpTaskCheckout)
- apps/maestro/src/core/worker-runtime.ts, worker-prune.ts, epics.ts (finishWorker) as needed, and their plugin-entries bundles; plugins/maestro/scripts/maestro-worker-runtime.cjs
- tests under apps/maestro/test
- plugins/maestro/.claude-plugin/plugin.json (version); generated plugins/maestro/scripts/lib/*.cjs and .claude/scripts mirrors
- .claude/skills/task-queue (landing) and .claude/skills/maestro-architecture docs
- parallel OK with 212 (also edits maestro-task-status.cjs) and with the registration task in this batch: whoever merges second rebases, runs pnpm refresh:runtime and takes the next patch version

## Blocked by

None — can start immediately
