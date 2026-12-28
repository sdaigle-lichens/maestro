# Question q001: 426-every-maestro-run-works-in-its-own-worktree-and-the-printed-worktree-command-names-its-session.md

- Task: 426-every-maestro-run-works-in-its-own-worktree-and-the-printed-worktree-command-names-its-session.md
- Question file: .claude/maestro-tasks/notes/426-every-maestro-run-works-in-its-own-worktree-and-the-printed-worktree-command-names-its-session.question.md
- Written: 2026-12-28T17:11:34.482Z
- From session: task-426

# Task 426: host runtime refresh needed before the commit stop

Blocked: the parity test and the .claude/scripts mirror need a runtime refresh, which a containerized worker must not run.
Ask: please have the user run on the HOST, exactly:

! pnpm --dir /Users/samuel-d/Documents/gits/maestro-task-426 refresh:runtime

Then reply that it ran. I will re-run the parity test and the affected tests, then file the commit approval request.
If unanswered: I wait; no commit is requested before the parity test runs.
