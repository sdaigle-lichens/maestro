# Direction brief — task 365 (round 1)

## Goal
Refuse a `Merge request:` report and `approval-request --stop merge` while the task-NNN worktree has uncommitted changes (naming the files, saying to commit them with the user's approval first). Commit stop unchecked.

## Deviations
- approval-request's handler is in `plugins/maestro/scripts/maestro-epic.cjs` (hand-written script), not `epics.ts` as the ticket assumed; both checks are wired there.
- docker-merge's tolerance was an inline filter written twice in `maestro-task-status.cjs` (merge checks + merge-plan): it tolerates only `?? .claude/maestro.json` and `?? .claude/`. It is now one shared function `isToleratedWorktreeStatusLine` in landing-guards.ts used by both script sites and the new check (a small refactor of docker-merge's own code, no behaviour change).

## Decisions
- New `checkTaskWorktreeCommitted` in landing-guards.ts: finds the task worktree via `git worktree list`, reads `git status --porcelain`; fails closed when either cannot be read or the task has no number. A task branch with no worktree passes (docker-merge makes no worktree check then either).
- A done report that is not a `Merge request:` is not checked (ticket names only merge requests).
- Ignored-mode worktree whose whole `.claude/` is untracked shows only `?? .claude/` — tolerated, matching docker-merge.
- guarded-files.txt: no new line needed (landing-guards.ts, maestro-epic.cjs, maestro-task-status.cjs already listed).

## Touches
- apps/maestro/src/core/landing-guards.ts
- apps/maestro/src/core/plugin-entries/maestro-epic.ts, maestro-session.ts (exports)
- plugins/maestro/scripts/maestro-epic.cjs, maestro-task-status.cjs
- plugins/maestro/scripts/lib/maestro-epic.cjs, maestro-session.cjs (rebuilt)
- plugins/maestro/.claude-plugin/plugin.json 0.16.127 → 0.16.128
- apps/maestro/test/core/merge-request-worktree-365.test.ts (new)

## Sibling impact
- Touches maestro-task-status.cjs's merge code and plugin.json: 364 (guard helpers) and 366 run in parallel; whichever merges second re-bumps and reruns refresh:runtime (per ticket).
- .claude/scripts mirrors need the host's `pnpm refresh:runtime` (parity/worktree-merge byte-identity tests fail until then).

## Questions
None.
