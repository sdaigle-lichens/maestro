# Epic: post-399-fixes

## Goal

Fix the Maestro defects found while running and landing task 399: unchecked documented commands, ignored hand-backs from agents with no planned step, and a rebase command that suggests erasing uncommitted work.

## Scope

In: tasks 400, 401 and 402, the worker-container hook fix (406), and small follow-ups they raise. Out: the hand-off seeds shipped to other projects (400), and setting aside the task tracker or a task's own file during a rebase (402, decided with the user).

## Decisions

- One epic for the three tasks (manager, 2026-12-25): the user asked for all three to be managed together, and a Docker worker's merge needs an epic to record its test run.
- The three run in parallel; merges follow the plan below.
- Version: 401 landed as 0.16.157. 402 takes 0.16.158 in its merge turn (or the next free patch if main moves).
- Hold lifted (2026-12-25): the hooks run in the Docker workers with 0.16.156. Still in force: no agent step is marked by hand. 402's agent steps were marked by hand before the fix, so its @test and @reviewer steps run again, recorded by the hooks, before it lands (manager). Started after 401 merged.
- 406 hook fix: see EPIC-decisions.md.
- 401: see EPIC-decisions.md.
- 403, 404 and 405 (epic token-saving) are held by their manager until 402 is merged too (401 is). Send token-saving a note when 402 lands.
- Shared files: generated libs and mirrors are resolved with `pnpm refresh:runtime` in the worker's worktree, never hand-merged.

## Merge plan

Base: `main` (origin/HEAD) for every task. Merged tasks (400, 401, 406): see EPIC-decisions.md.

| Order | Task | Shared surfaces | Notes |
| --- | --- | --- | --- |
| 1 | 402 | maestro-task-status.cjs, generated libs and mirrors, plugin.json | Running: @test and @reviewer again, then commit, then its merge turn (main in, generated files rebuilt, next version). |
