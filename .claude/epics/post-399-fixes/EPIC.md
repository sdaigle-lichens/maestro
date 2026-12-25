# Epic: post-399-fixes

## Goal

Fix the Maestro defects found while running and landing task 399: unchecked documented commands, ignored hand-backs from agents with no planned step, and a rebase command that suggests erasing uncommitted work.

## Scope

In: tasks 400, 401 and 402, the worker-container hook fix (406), and small follow-ups they raise. Out: the hand-off seeds shipped to other projects (400), and setting aside the task tracker or a task's own file during a rebase (402, decided with the user).

## Decisions

- One epic for the three tasks (manager, 2026-12-25): the user asked for all three to be managed together, and a Docker worker's merge needs an epic to record its test run.
- The three run in parallel; merges follow the plan below.
- Version: 400 bumps nothing. 401 and 402 each need one plugin.json patch bump (0.16.155 at the start); whoever merges second takes the next version above the first.
- Hold (user, 2026-12-25): Maestro's hooks do not run in the Docker workers (p003, `.claude/maestro-tasks/notes/401-hooks-diagnosis.md`). Cause confirmed in worker 401: the organization's remote managed settings replace the mounted managed file. Task 406 fixes that and is merged first. Until then 401 and 402 are on hold (no step marked by hand, no commit) and no new Docker worker is started.
- 406's plan review (2026-12-25) is closed by the user. F1, F2, F3 and F5 were taken. F4: the rollout was taken; 401's and 402's "Blocked by" stay unedited because both have started, so the order is held here.
- 403, 404 and 405 (epic token-saving) wait for 401, so they wait for 406 too.
- Shared files: generated libs and mirrors are resolved with `pnpm refresh:runtime` in the worker's worktree, never hand-merged.

## Merge plan

Base: `main` (origin/HEAD) for every task.

| Order | Task | Shared surfaces | Notes |
| --- | --- | --- | --- |
| - | 400 | none | Merged as 9300f18a. |
| 1 | 406 (hook fix) | worker launcher, hook arbitration and guard scripts, maestro-epic.cjs, generated libs and mirrors, plugin.json | Takes the next free version. Runs in a host worker, never in Docker. |
| 2 | 401 | maestro-task-status.cjs, generated libs and mirrors, plugin.json | On hold. After the hook fix, before 402; version moves up accordingly. |
| 3 | 402 | maestro-task-status.cjs, generated libs and mirrors, plugin.json | On hold. After 401: brings in main, rebuilds the generated files, takes the next version. |
