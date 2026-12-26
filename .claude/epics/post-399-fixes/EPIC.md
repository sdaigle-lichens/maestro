# Epic: post-399-fixes

## Goal

Fix the Maestro defects found while running and landing task 399: unchecked documented commands, ignored hand-backs from agents with no planned step, and a rebase command that suggests erasing uncommitted work.

## Scope

In: tasks 400, 401 and 402, the worker-container hook fix (406), and small follow-ups they raise. Out: the hand-off seeds shipped to other projects (400), and setting aside the task tracker or a task's own file during a rebase (402, decided with the user).

## Decisions

- One epic for the three tasks (manager, 2026-12-25): the user asked for all three to be managed together, and a Docker worker's merge needs an epic to record its test run.
- The three run in parallel; merges follow the plan below.
- Version: 406 took 0.16.156. 401 and 402 each need one plugin.json patch bump: 401 takes the next free version in its merge turn, 402 the one after.
- Hold lifted (2026-12-25): the hooks run in both Docker workers with 0.16.156. Still in force: no agent step is marked by hand. 401 has @backend hand back again so the hooks record it (q002). 402 stays paused until 401 is merged; its agent steps were marked by hand before the fix, so its @test and @reviewer steps run again, recorded by the hooks, before it lands (manager).
- 406 hook fix: see EPIC-decisions.md.
- 403, 404 and 405 (epic token-saving) are held by their manager until both 401 and 402 are merged. Send token-saving a note when 402 lands.
- Shared files: generated libs and mirrors are resolved with `pnpm refresh:runtime` in the worker's worktree, never hand-merged.

## Merge plan

Base: `main` (origin/HEAD) for every task. Merged tasks (400, 406): see EPIC-decisions.md.

| Order | Task | Shared surfaces | Notes |
| --- | --- | --- | --- |
| 1 | 401 | maestro-task-status.cjs, maestro-session.cjs, generated libs and mirrors, plugin.json | Running. Lands before 402. |
| 2 | 402 | maestro-task-status.cjs, generated libs and mirrors, plugin.json | Paused until 401 is merged: then brings in main, rebuilds the generated files, takes the next version. |
