# Epic: post-399-fixes

## Goal

Fix the Maestro defects found while running and landing task 399: unchecked documented commands, ignored hand-backs from agents with no planned step, and a rebase command that suggests erasing uncommitted work.

## Scope

In: tasks 400, 401 and 402, the worker-container hook fix (406), and small follow-ups they raise. Out: the hand-off seeds shipped to other projects (400), and setting aside the task tracker or a task's own file during a rebase (402, decided with the user).

## Decisions

- One epic for the three tasks (manager, 2026-12-25): the user asked for all three to be managed together, and a Docker worker's merge needs an epic to record its test run.
- The three run in parallel; merges follow the plan below.
- Version: whoever merges bumps. main is at 0.16.162 (408, landed 2026-12-26).
- No agent step is marked by hand: the hooks record it, or the worker stops and asks.
- 406 hook fix: see EPIC-decisions.md.
- 401 and 402: see EPIC-decisions.md.
- 403, 404 and 405 (epic token-saving) were held until 401 and 402 merged. Both have; token-saving gets a note.
- Shared files: generated libs and mirrors are resolved with `pnpm refresh:runtime` in the worker's worktree, never hand-merged.
- 407: merged, see EPIC-decisions.md.
- 408: merged, see EPIC-decisions.md.

## Merge plan

Base: `main` (origin/HEAD) for every task. Merged tasks (400, 401, 402, 406, 407, 408): see EPIC-decisions.md. No task is left to merge.
