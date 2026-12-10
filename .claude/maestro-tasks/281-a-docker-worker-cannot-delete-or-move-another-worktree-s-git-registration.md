# A Docker worker cannot delete or move another worktree's git registration

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

While several containerized workers ran on one project, the git registrations (.git/worktrees/<name>) of three worktrees disappeared while their folders stayed on disk. One belonged to a running task, whose uncommitted work then could not be committed (git status failed with 'not a git repository'). Verified cause of the exposure: the worker launcher mounts the whole .git/worktrees directory writable in every container but mounts only the container's own worktree folder, so inside a container every sibling worktree looks missing and git worktree list shows them as prunable. Any git worktree prune there (an agent, a skill, a tool, or git gc --auto) deletes the siblings' admin directories on the host. Which command actually ran was not proven; this task closes the hole regardless.

Wanted: (1) In the container, .git/worktrees is read-only, and only the worker's own admin entry (resolved at launch from its worktree's .git file) is mounted writable over it, using the same read-only-over-writable layering the ref guard (191) uses, so a later mount wins. Everything a worker does in its own worktree (commit, rebase, reset, index and lock files, the ref guard) keeps working. (2) The container's git environment sets gc.worktreePruneExpire=never (through the GIT_CONFIG_* environment variables), so git gc --auto cannot prune either. (3) Host-side safety net: when maestro-task-status.cjs (and the manager's view of an epic's workers, if it lists task folders) meets a task folder whose .git file points to a missing admin directory, it reports it and prints the recovery steps instead of ignoring the folder. git worktree repair alone cannot recreate a deleted admin directory; the steps that worked by hand were: save the uncommitted work as a patch from a temporary index, git worktree add the task branch in a new folder, git apply --index the patch there, swap the folders, then git worktree repair. Work out exact, copy-pasteable commands and include them in the message, including messages in source code.

Host workers are unchanged. Includes code in the worker launcher's mount list and container environment, the task-status script, tests, a live check in a real container, the plugin version bump (patch), regenerated libs, refresh:runtime mirrors, the parity test, and the docs that describe the container mounts.

## Acceptance criteria

- [ ] In the container, .git/worktrees is mounted read-only and only the worker's own .git/worktrees/<name> entry is mounted writable over it; tests cover the mount list
- [ ] The container's git environment sets gc.worktreePruneExpire=never
- [ ] Proven live in a real container next to a sibling worktree: git worktree prune, and git worktree remove/move of the sibling, fail and the sibling's registration survives; commit, rebase and reset in the worker's own worktree still work
- [ ] maestro-task-status.cjs reports a task folder whose .git points to a missing admin directory and prints copy-pasteable recovery commands (tested)
- [ ] Host workers are unchanged (tests)
- [ ] The full suite is green; plugin version bumped (patch), libs regenerated, refresh:runtime run, the parity test passes, and the docs describing the container mounts are updated

## Touched surfaces

- apps/maestro/src/core/worker-runtime.ts (workerMounts, GIT_WRITABLE_PATHS, container env) and its plugin-entries bundle; plugins/maestro/scripts/maestro-worker-runtime.cjs
- plugins/maestro/scripts/maestro-task-status.cjs (broken-registration report)
- tests under apps/maestro/test
- plugins/maestro/.claude-plugin/plugin.json (version); generated plugins/maestro/scripts/lib/*.cjs and .claude/scripts mirrors
- .claude/skills/maestro-architecture and the docs describing the container mounts
- parallel OK with 256 (also rebuilds workerMounts): merge order this task then 256, 256 rebases and keeps the narrowed .git/worktrees mounts
- parallel OK with 279 and with the disk-cleanup task in this batch: whoever merges second rebases, runs pnpm refresh:runtime and takes the next patch version

## Blocked by

None — can start immediately
