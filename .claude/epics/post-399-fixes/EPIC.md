# Epic: post-399-fixes

## Goal

Fix the Maestro defects found while running and landing task 399: unchecked documented commands, ignored hand-backs from agents with no planned step, and a rebase command that suggests erasing uncommitted work.

## Scope

In: tasks 400, 401 and 402, the worker-container hook fix (406), and small follow-ups they raise. Out: the hand-off seeds shipped to other projects (400), and setting aside the task tracker or a task's own file during a rebase (402, decided with the user).

## Decisions

- One epic for the three tasks (manager, 2026-12-25): the user asked for all three to be managed together, and a Docker worker's merge needs an epic to record its test run.
- The three run in parallel; merges follow the plan below.
- Version: whoever merges bumps. main is at 0.16.161 (token-saving 403, landed 2026-12-26); 408 takes 0.16.162 in its merge turn.
- No agent step is marked by hand: the hooks record it, or the worker stops and asks.
- 406 hook fix: see EPIC-decisions.md.
- 401 and 402: see EPIC-decisions.md.
- 403, 404 and 405 (epic token-saving) were held until 401 and 402 merged. Both have; token-saving gets a note.
- Shared files: generated libs and mirrors are resolved with `pnpm refresh:runtime` in the worker's worktree, never hand-merged.
- 407: merged, see EPIC-decisions.md.
- 408 (added 2026-12-26, the user said yes): the gap found while running 407 (p018). Started 2026-12-26, after 407 merged; lands after token-saving 403. Plan review: see EPIC-decisions.md.

## Merge plan

Base: `main` (origin/HEAD) for every task. Merged tasks (400, 401, 402, 406, 407): see EPIC-decisions.md.

| Order | Task | Shared surfaces | Notes |
| --- | --- | --- | --- |
| 1 | 408 | plugin.json version, generated libs and mirrors (token-saving 403) | After 403 lands: bring in main, rebuild, take the next version. Its container has code-graph 0.3.75, so changed ast.json files need a host extract and apply. |
