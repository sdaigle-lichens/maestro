# A merge refused for a host-side reason no longer tells the worker to fix it and names the paths, the worker's worktree and session log are kept until the post-mortem and cleanup, and a resumed worker records its new pane

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Three snags (originally four; point 3 was dropped on 2026-12-06, see Manager direction) from the containerized-workers post-mortem (2026-12-05, tasks 231 and 233), all in how the host merge and the epic manager handle a finished Docker worker. (1) The host merge of 231 was refused three times for reasons on the host or in the main checkout (the manager's own uncommitted change to the project config, a staged generated file the sandbox could not unstage, an ignored dependency folder). Each refusal automatically messaged the worker to fix it on its task branch, so the worker acted before the manager's hold reached it: it asked for an unneeded commit and for a path the message did not name. Wanted: a refusal whose cause is on the host or in the main checkout does not message the worker at all; a refusal the worker must fix still messages it and includes the exact paths; the manager's output always names the paths. (2) The host merge removes the task worktree, which holds the worker's ephemeral session log, before the manager has run the worker's post-mortem; the 231 worker's log was lost this way. Wanted: the merge keeps the worktree when the worker is still recorded in the epic, and the cleanup step (finish-worker) removes it. (3) Dropped: task 252 (epic manager-worker-messaging) replaces it. Do not reorder the maestro-manager skill's post-merge steps here. (4) A Docker worker relaunched with resume in a new herdr tab did not record its new pane, so the manager's review verdict found no pane and was not delivered. Wanted: a resumed launch records the pane it runs in for that worker, the same way the first launch does. Assumed, unverified: where the merge decides who gets the refusal message, and that the resume path skips the pane record; check both first. Includes code in the merge and epic commands and the worker launcher, user-facing messages in source, the published maestro-manager skill text, tests for each of the three, the plugin version bump (patch), regenerated libs, refresh:runtime mirrors and the parity test.

## Acceptance criteria

- [ ] A merge refused for a host or main-checkout reason sends the worker no message; a refusal the worker must fix messages it with the exact paths; the manager's output names the paths in both cases (tests)
- [ ] The merge keeps the task worktree while the worker is still recorded in the epic, and finish-worker removes it (tests)
- [ ] A Docker worker resumed in a new pane has that pane recorded, and a review verdict sent afterwards reaches it (test)
- [ ] Full suite green; plugin version bumped (patch), libs regenerated, refresh:runtime run and the parity test passes

## Touched surfaces

- apps/maestro/src/core landing/merge (maestro-task-status merge) and epics (finish-worker, add-worker) and their plugin-entries bundles
- apps/maestro/src/core worker runtime (resume launch)
- plugins/maestro/skills/maestro-manager/SKILL.md
- .claude/skills/maestro-architecture or task-queue where they describe the merge or cleanup
- tests under apps/maestro/test
- plugins/maestro/.claude-plugin/plugin.json (version); generated plugins/maestro/scripts/lib/*.cjs and .claude/scripts mirrors
- parallel OK with the other tasks of this batch and with 217, 218, 222, 224, 225, 230, 232 and 234 on the plugin version and generated libs: whoever merges second rebases, rebuilds and takes the next patch version; overlaps 235 on the maestro-manager skill: merge order 235 then this task, this task rebases

## Manager direction

- 2026-12-06 (note n020 from the manager-worker-messaging epic, user decision): point (3), reordering the manager's post-merge steps around the post-mortem, is dropped. Task 252 replaces it: each epic worker records its own post-mortem before its done report, and the manager closes a Docker worker itself after a verified merge. 252 is blocked by this task and 224 and rebases onto them. Keep point (2): the worktree stays until cleanup as a safety net. Leave the maestro-manager skill's post-merge order alone unless a sentence describes the worktree removal, which point (2) changes.

## Blocked by

None — can start immediately
