# Task 238 — direction brief (manager review)

## Goal
(1) A host-side merge refusal no longer messages the worker; a worker-fixable one does, with exact paths; the manager's output always names the paths. (2) merge/mark-merged keep the task worktree while the worker is still recorded in the epic; finish-worker removes it. (4) A resumed Docker launch records its pane. Point 3 is dropped (task 252).

## Deviations
- Pane record on resume: the launcher now records the pane from --pane, else HERDR_PANE_ID, on every launch. Unverified that herdr sets HERDR_PANE_ID; the manager's add-worker --pane step stays as fallback.
- Dirty-target path list shows up to 50 paths (was 10).
- The backend agent's first full run had 1 flaky failure (landing-192, lock-wait); a rerun of `just verify` in the worktree exited 0.

## Decisions
- refuse(message, extra, workerPaths): worker paths given only for worker-fixable causes (uncommitted worktree paths, merge conflict, task not done); all else sends the worker nothing.
- Worktree kept via activeWorkerOfTask in epics.ts; finish-worker removes without force, and leaves a dirty/unmerged one named with the command.
- Plugin version 0.16.44; libs regenerated, refresh:runtime run.

## Touches
apps/maestro/src/core: epics.ts, worker-delivery.ts, plugin-entries/maestro-epic.ts; plugin scripts maestro-task-status, maestro-epic, maestro-worker-runtime (generated); maestro-manager SKILL.md (worktree-removal sentences, resume-pane clause); skills maestro-architecture and task-queue notes; tests merge-host-refusal-238, resume-pane-238, worker-delivery-221.

## Sibling impact
Overlaps 235 on the maestro-manager skill (235 merges first, this rebases). 252 builds on this. Plugin version/libs: whoever merges second rebases and takes the next patch.

## Questions
None.
