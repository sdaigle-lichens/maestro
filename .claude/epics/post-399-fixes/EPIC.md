# Epic: post-399-fixes

## Goal

Fix the Maestro defects found while running and landing task 399: unchecked documented commands, ignored hand-backs from agents with no planned step, and a rebase command that suggests erasing uncommitted work.

## Scope

In: tasks 400, 401 and 402, the worker-container hook fix (406), and small follow-ups they raise. Out: the hand-off seeds shipped to other projects (400), and setting aside the task tracker or a task's own file during a rebase (402, decided with the user).

## Decisions

- One epic for the three tasks (manager, 2026-12-25): the user asked for all three to be managed together, and a Docker worker's merge needs an epic to record its test run.
- The three run in parallel; merges follow the plan below.
- Version: 401 landed as 0.16.157, 402 as 0.16.158, token-saving 404 as 0.16.159. 407 becomes 0.16.160 in its merge turn unless another task takes it first.
- No agent step is marked by hand: the hooks record it, or the worker stops and asks.
- 406 hook fix: see EPIC-decisions.md.
- 401 and 402: see EPIC-decisions.md.
- 403, 404 and 405 (epic token-saving) were held until 401 and 402 merged. Both have; token-saving gets a note.
- Shared files: generated libs and mirrors are resolved with `pnpm refresh:runtime` in the worker's worktree, never hand-merged.
- 407 (added 2026-12-25, the user said yes): from the end-of-epic scan. Held until the installed plugin and the worker image are 0.16.158.
- 408 (added 2026-12-26, the user said yes): the gap found while running 407 (p018). Starts only after 407 merges. Plan review: see EPIC-decisions.md.

## Merge plan

Base: `main` (origin/HEAD) for every task. Merged tasks (400, 401, 402, 406): see EPIC-decisions.md.

| Order | Task | Shared surfaces | Notes |
| --- | --- | --- | --- |
| 1 | 407 | plugin.json version, generated libs and mirrors, maestro-task-status.cjs (403 to 405 in token-saving) | Whoever merges later brings in main, rebuilds and takes the next version. |
| 2 | 408 | protected-plugin.ts, shell-names.ts and the guard-design catalogue (407); plugin.json version, generated libs and mirrors | Blocked by 407 and built on its shell-name set. Whoever merges bumps. |
