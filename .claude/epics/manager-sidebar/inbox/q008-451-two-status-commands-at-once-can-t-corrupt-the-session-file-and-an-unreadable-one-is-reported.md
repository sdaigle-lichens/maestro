# Question q008: 451-two-status-commands-at-once-can-t-corrupt-the-session-file-and-an-unreadable-one-is-reported.md

- Task: 451-two-status-commands-at-once-can-t-corrupt-the-session-file-and-an-unreadable-one-is-reported.md
- Question file: .claude/maestro-tasks/notes/451-two-status-commands-at-once-can-t-corrupt-the-session-file-and-an-unreadable-one-is-reported.question.md
- Written: 2026-12-30T22:50:37.575Z
- From session: manager-sidebar-451

# 451: host refresh needed before the commit stop

Blocked: land-the-task step 5. Plugin changes are complete and reviewed. The .claude/scripts mirrors in the worktree are stale, so parity.test.ts 066/087 fail. A containerized worker must never run pnpm refresh:runtime.

Ask: please have the user run this on the HOST, then reply that it ran:

! pnpm --dir /Users/samuel-d/Documents/gits/maestro-task-451 refresh:runtime

(Not plain `pnpm refresh:runtime`: that would refresh the main checkout.)

After it: I rerun parity.test.ts and just affected-tests in the worktree, then request the commit approval for branch task-451.
If unanswered: I wait; no commit request until parity is green.
