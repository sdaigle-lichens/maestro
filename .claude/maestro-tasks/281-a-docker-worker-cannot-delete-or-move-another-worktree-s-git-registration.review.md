# Task 281 review brief (direction)

## Goal
In a docker worker, make .git/worktrees read-only with only the worker's own admin entry writable over it; set gc.worktreePruneExpire=never; report broken task-folder registrations with recovery commands.

## Deviations
- Own-entry mount is skipped when the worktree does not exist yet (first prepare container): .git/worktrees stays writable for that one launch, so `git worktree add` can create the entry. A worker whose own container creates the worktree (no install step) runs writable that first time; relaunch/resume gets the narrowed mounts.
- Live container check not run: no docker in the worker container; host commands handed to the user.

## Decisions
- worktreeAdminDir() resolves the own entry from the worktree's .git file, rejects anything outside <repo>/.git/worktrees.
- Env via GIT_CONFIG_COUNT/KEY_0/VALUE_0 on run, prepare and install containers.
- Broken-registration scan covers sibling <repo>-task-NNN folders; report printed by maestro-task-status.cjs sync/worktree/worker-worktree and in the epic ready view.

## Touches
worker-runtime.ts, worktree.ts, epics.ts, plugin-entries (maestro-session, maestro-worker-runtime), maestro-worker-runtime.cjs, maestro-task-status.cjs, plugin.json (0.16.48), generated libs.

## Sibling impact
256 also rebuilds workerMounts: merges after this task and keeps the narrowed .git/worktrees mounts. 279 and the disk-cleanup task: second merger rebases, refreshes runtime, takes next patch version.

## Questions
None.
