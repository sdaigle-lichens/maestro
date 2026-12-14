# Task 314 — direction brief (round 1)

## Goal

Landing must work when the default branch name (e.g. `dev`) is also a tracked folder: no branch or revision name may ever be read as a path by git.

## Deviations

- Also fixed `git diff HEAD` calls (a tracked top-level file named `HEAD` breaks them the same way) and covered that in the test. Small scope widening, same bug class.
- merge-plan, mark-merged and worker-worktree already passed before the fix; the test covers them anyway. The failing-before-fix cases are rebase, switch-back and the HEAD-file merge.

## Decisions

- `--` after revisions for path-taking commands (diff, log, rev-list, reset). `trustPlanFor` branch tip uses `rev-parse --verify --quiet <branch>^{commit}`.
- Commands that never take paths (merge, rebase, switch, merge-base, merge-tree, worktree add, cat-file/show `rev:path`, rev-parse --verify) were judged already safe and left alone; `switch --` would mean a path.
- Plugin 0.16.79 → 0.16.80 (patch).

## Touches

- apps/maestro/src/core/landing-guards.ts, landing-plan.ts, landing.ts, rebase-guard.ts
- plugins/maestro/scripts/maestro-task-status.cjs (hand-written)
- plugins/maestro/scripts/lib/maestro-session.cjs, maestro-epic.cjs (regenerated)
- plugins/maestro/.claude-plugin/plugin.json
- new: apps/maestro/test/core/landing-dev-branch-314.test.ts (real fixture repo)

## Sibling impact

- Task 289 (containerized-workers) shares plugin version, libs and maestro-task-status.cjs: whoever merges second rebases, rebuilds and re-bumps (as the ticket says).
- `.claude/scripts` mirrors need `! pnpm refresh:runtime` from the user before the parity test.

## Questions

None.
