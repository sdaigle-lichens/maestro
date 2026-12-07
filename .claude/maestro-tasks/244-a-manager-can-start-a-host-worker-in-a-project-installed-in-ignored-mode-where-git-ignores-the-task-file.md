# A manager can start a host worker in a project installed in ignored mode, where git ignores the task file

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Reported by another project (plugin 0.16.17, host workers, default branch dev). maestro-install's ignored mode adds .claude/ to the clone-local git exclude file, so task files under .claude/maestro-tasks/ are never tracked. The manager's prepare step before spawning a host worker (maestro-task-status.cjs worker-worktree, task 204) refuses unless the task file is committed on the start branch, and tells the user to commit it, which git will not do for an ignored file. So in an ignored-mode project no host worker can be started through ready -> prepare -> launch. Wanted: when the task file is untracked because git ignores it (git check-ignore), worker-worktree copies it into the new worktree at the same path, the way task 163 already provisions git-excluded nested .claude folders into a new worktree, prints a one-line notice saying it copied an ignored task file, and goes on to create the worktree and write the commit grant as today. A task file that is untracked and NOT ignored (a forgotten commit) is still refused as today. maestro-epic.cjs ready also notices an ignored task file on a host task's prepare line and says the file will be copied, so the user is not surprised. Must keep: the worker's session starts in the worktree and finds .claude/maestro-tasks/<task.md> there; the commit grant still lands in the worktree's own .claude/settings.local.json; the main checkout's settings are never written; the copied file must not break the Docker workers' stale-task-file stamp check; the copy must not make merge harder (no bookkeeping commit of the copy, no untracked-file collision on merge, see tasks 083 and 192). Assumed, unverified: that the epic state, status.json and claim commands a worker runs from its worktree still read and write the main checkout's copies in ignored mode, not the worktree's copied folder; check this first and fix it in this task if it is wrong. Includes code in the plugin's task-status and epic scripts (and their TypeScript sources and regenerated libs where the logic lives there), user-facing messages in source code (the notice, the ready line, the refusal text for the not-ignored case), tests (ignored task file copied and worktree created with its grant; untracked not-ignored file still refused; committed file unchanged; ready shows the notice; merge of such a task lands cleanly), the maestro-manager skill's prepare paragraph and the task-queue or maestro-architecture skill where worker-worktree is described, the plugin version bump (patch), refresh:runtime mirrors and the parity test.

## Acceptance criteria

- [ ] In a repo where .claude/ is git-excluded, worker-worktree on an epic's host task creates the worktree with the task file present and the commit grant written, and prints a notice that it copied an ignored task file (test)
- [ ] An untracked task file that git does not ignore is still refused with a message telling the user to commit it; a committed task file behaves as before (tests)
- [ ] ready's prepare line for a host task with an ignored task file says the file will be copied (test)
- [ ] From that worktree, the worker's claim, status and epic report commands update the main checkout's status.json and epic state, and merging the task lands with no untracked-file collision (tests or recorded check)
- [ ] The Docker workers' stale-task-file check still passes or refuses exactly as before
- [ ] Full suite green; plugin version bumped (patch), libs regenerated if touched, refresh:runtime run and the parity test passes

## Touched surfaces

- plugins/maestro/scripts/maestro-task-status.cjs (worker-worktree) and plugins/maestro/scripts/maestro-epic.cjs (ready) and their .claude/scripts mirrors
- possibly apps/maestro/src/core/plugin-entries/*.ts and generated plugins/maestro/scripts/lib/*.cjs (excluded-dir provisioning, claims)
- plugins/maestro/skills/maestro-manager/SKILL.md (prepare paragraph); .claude/skills/task-queue or maestro-architecture
- tests under apps/maestro/test
- plugins/maestro/.claude-plugin/plugin.json (version)
- parallel OK with every queued task on the plugin version, generated libs and mirrors: whoever merges second rebases, rebuilds and takes the next patch version; overlaps 235 and 238 on the maestro-manager skill: whoever merges second rebases

## Blocked by

None — can start immediately

## Post-Mortem

- **Problem:** The reviewer failed the first pass: a failed `git ls-files` in the new ignored-runtime copy was swallowed, so the worktree was reported ready with nothing copied; relative symlinks were also rewritten to point into the main checkout.
  **Fix:** none
- **Problem:** The ticket asked to copy only the task file, but an ignored-mode worktree also lacks the Maestro runtime, so the scope grew during the build.
  **Fix:** none
- **Problem:** `fallback-delivery-223` and `worktree-note-docker-223` hardcoded `/tmp/claude-501`, so the suite was red on a machine with another user id before this task's work was counted.
  **Fix:** none
