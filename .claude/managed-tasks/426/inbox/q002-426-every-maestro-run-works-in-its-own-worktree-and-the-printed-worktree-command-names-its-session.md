# Question q002: 426-every-maestro-run-works-in-its-own-worktree-and-the-printed-worktree-command-names-its-session.md

- Task: 426-every-maestro-run-works-in-its-own-worktree-and-the-printed-worktree-command-names-its-session.md
- Question file: .claude/maestro-tasks/notes/426-every-maestro-run-works-in-its-own-worktree-and-the-printed-worktree-command-names-its-session.question-2.md
- Written: 2026-12-28T17:50:40.596Z
- From session: task-426

# Task 426: second host runtime refresh needed

The r004 fix is ready (uncommitted): only plugins/maestro/scripts/maestro-task-status.cjs changed, and the live-session refusal with origin/HEAD unset names both git remote set-head commands again. No test expectation changed. Version stays 0.16.177.
Checks: 100 test files incl. all three landing-guards-182 files: 2899 pass, 12 skipped, 1 fail (worktree-merge.test.ts mirror check, expected until the refresh). just lint and just typecheck ok.
Ask: please have the user run on the HOST, exactly:

! pnpm --dir /Users/samuel-d/Documents/gits/maestro-task-426 refresh:runtime

Then I run the parity test and the mirror-check file, and file the commit approval request. Meanwhile the changed code gets a reviewer and cold-review re-check (code changed after review, guarded file).
If unanswered: I wait; no commit is requested.
