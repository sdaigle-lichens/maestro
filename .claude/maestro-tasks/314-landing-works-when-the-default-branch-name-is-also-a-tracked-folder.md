# Landing works when the default branch name is also a tracked folder

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Reported from another project (plugin 0.16.69): its default branch is `dev` and it also tracks a `dev/` folder. Landing a task failed during the rebase onto the default branch with `fatal: ambiguous argument 'dev': both revision and filename. Use '--' to separate paths from revisions`.

Verified cause, still on main: `pathsChangedBetween` in the landing guards runs `git diff --name-only ... <from> <to>` with no `--` after the revisions. Its callers include the merge plan (merge-base to branch), the rebase guard (branch/onto and from/onto pairs) and a HEAD-to-default-branch check in the task-status entry.

Fix it so no branch or revision name can ever be read as a path:
1. End the revisions with `--` in `pathsChangedBetween` and every other git call in the app's core code and the plugin's hand-written scripts that passes a branch or revision name (diff, log, rev-list, merge-base, cat-file, show, switch/checkout, rebase, merge, and the like), or use an unambiguous form such as `refs/heads/<name>` where `--` does not apply. Audit them all, not just the reported call; list what was changed and what was judged already safe in the done report.
2. A regression test against a real fixture repository whose default branch is `dev` and which tracks a `dev/` folder: the merge plan, rebase, merge, mark-merged and host worker-worktree preparation all work there.

This changes plugin behaviour: bump the plugin patch version, rebuild the generated plugin libs, and prove parity of the tracked `.claude/scripts` mirrors (the `refresh:runtime` step is handed to the user as a `!` command).

## Acceptance criteria

- [ ] In a fixture repo whose default branch `dev` also has a tracked `dev/` folder, merge-plan, rebase, merge, mark-merged and worker-worktree preparation all succeed (a regression test that fails before the fix)
- [ ] `pathsChangedBetween` and every audited git call that takes a branch or revision name ends its revisions with `--` or uses an unambiguous ref form; the done report lists the calls changed and those judged already safe
- [ ] Plugin patch version bumped, generated libs rebuilt, parity test green
- [ ] Full verification green at the landing

## Touched surfaces

- apps/maestro/src/core/landing-guards.ts
- apps/maestro/src/core/landing-plan.ts
- apps/maestro/src/core/rebase-guard.ts
- apps/maestro/src/core/plugin-entries/*.ts (git calls in the task-status and session entries)
- other apps/maestro/src/core files with git revision calls (worktree.ts, worktree-footprint.ts, ...)
- plugins/maestro/scripts/*.js (hand-written scripts with git calls)
- plugins/maestro/scripts/lib/*.cjs and .claude/scripts mirrors (generated)
- plugins/maestro/.claude-plugin/plugin.json (version)
- parallel OK with the host merge-turn task of this batch: merge order this task first, the merge-turn task second, which brings main in
- task 289 (containerized-workers) shares the plugin version, libs and maestro-task-status: whoever merges second rebases, rebuilds and re-bumps

## Blocked by

None — can start immediately
