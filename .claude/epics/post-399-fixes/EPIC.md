# Epic: post-399-fixes

## Goal

Fix the Maestro defects found while running and landing task 399: unchecked documented commands, ignored hand-backs from agents with no planned step, and a rebase command that suggests erasing uncommitted work.

## Scope

In: tasks 400, 401 and 402, and small follow-ups they raise. Out: the hand-off seeds shipped to other projects (400), and setting aside the task tracker or a task's own file during a rebase (402, decided with the user).

## Decisions

- One epic for the three tasks (manager, 2026-12-25): the user asked for all three to be managed together, and a Docker worker's merge needs an epic to record its test run.
- The three run in parallel; merges follow the plan below.
- Version: 400 bumps nothing. 401 and 402 each need one plugin.json patch bump (0.16.155 at the start); whoever merges second takes the next version above the first.
- Shared files: generated libs and mirrors are resolved with `pnpm refresh:runtime` in the worker's worktree, never hand-merged.

## Merge plan

Base: `main` (origin/HEAD) for every task.

| Order | Task | Shared surfaces | Notes |
| --- | --- | --- | --- |
| 1 | 400 | none | `.claude/handoffs/backend/test.md` only; no version bump. May merge at any point. |
| 2 | 401 | maestro-task-status.cjs, generated libs and mirrors, plugin.json | Before 402. |
| 3 | 402 | maestro-task-status.cjs, generated libs and mirrors, plugin.json | After 401: brings in main, rebuilds the generated files, takes the next version. |
