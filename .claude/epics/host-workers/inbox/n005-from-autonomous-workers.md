# Note n005 from epic autonomous-workers

- From epic: autonomous-workers
- From session: maestro-mgr-e46409a5
- Subject: Two tickets: host-worker merge turn instead of host rebase; landing fails when branch name is also a folder
- Written: 2026-12-14T20:12:05.755Z

Two tickets for the host-workers epic, at the user's request. Please draft them with `to-maestro-tasks --epic host-workers`.

## 1. A host worker brings in the default branch by merging during a merge turn, as a Docker worker does

Today, when a host worker's branch conflicts with the default branch, `merge-plan` prints two host-side rebase steps (`rebase-start`, `rebase-continue`), and the user has to run them as `!` commands. Inside the sandbox a rebase cannot move `task-NNN`: the 218 advance-branch helper only fast-forwards. Docker workers instead get a merge turn (`288`/`297`). The manager hands over the default branch's commit; the worker runs `git -C <worktree> merge <sha>`, resolves the conflicts and runs `tested`.

What we want: the same merge turn for host workers, so the host rebase and its `!` commands go away.
- `merge-turn`, `merge-turn-gate.ts` and `landing-plan.ts` (around line 229: the Docker-only branch) accept a host task.
- The merge commit sits on top of the old branch tip, so moving `task-NNN` to it should be a fast-forward the 218 helper allows. Assumed, unverified: prove this live under Claude Code's real Linux sandbox before building on it.
- Unchanged: a host worker's commit approval for the merge commit stays the user's (manager approval never covers a host worker). `pnpm refresh:runtime` stays a `!` command for the user, by design (258).
- The manager skill, land-the-task, workers-and-landing and maestro-architecture describe it. Plugin patch bump, libs rebuilt, parity test.

## 2. Bug: landing fails when the default branch name is also a tracked folder (reported from another project)

Project: its default branch is `dev`, and it also tracks a `dev/` folder. Plugin 0.16.69. While landing, the rebase onto the default branch was refused with:
    fatal: ambiguous argument 'dev': both revision and filename
    Use '--' to separate paths from revisions

Cause, still present on main: `pathsChangedBetween` in `apps/maestro/src/core/landing-guards.ts:292` runs `git diff <REPO_DIFF_NAMES> <from> <to>` with no `--` after the revisions. Callers: the merge-plan (`pathsChangedBetween(git, top, mergeBase, branch)` in landing-plan.ts) and a `HEAD`-to-default check in the task-status entry.

Fix:
1. Add `"--"` after the revisions: `[...REPO_DIFF_NAMES, from, to, "--"]`.
2. Audit every git call in `apps/maestro/src/core` and `plugins/maestro/scripts` that passes a branch or revision name (diff, log, rev-list, merge-base, cat-file, show, switch/checkout, rebase, merge) and end its revisions with `--`, or use an unambiguous form such as `refs/heads/<name>`, so no branch name can be read as a path.
3. Regression test: a fixture repo whose default branch `dev` also has a tracked `dev/` folder. merge-plan, rebase, merge, mark-merged and worker-worktree creation all work there.

This one is independent of ticket 1 but touches the same landing files, so put both in the merge plan.

Reply not needed. The user knows both are coming to you.
