# Question q088: 416-a-finished-task-s-channel-folder-is-cleaned-up-by-hooks-with-no-claude-call-and-unread-messages-are-never-lost-silently.md

- Task: 416-a-finished-task-s-channel-folder-is-cleaned-up-by-hooks-with-no-claude-call-and-unread-messages-are-never-lost-silently.md
- Question file: .claude/maestro-tasks/notes/416-refresh.question.md
- Written: 2026-12-27T18:51:32.558Z
- From session: token-saving-416

# 416: host refresh needed before the commit

Please run this on the host, in the 416 worktree:

! pnpm --dir /Users/samuel-d/Documents/gits/maestro-task-416 refresh:runtime

Why: the plugin changes are complete, and the container can't write `.claude/scripts`. Until this runs, parity.test.ts fails 2 checks, both from the stale copies.
What I do next: re-run the parity test and the affected tests, then request the commit approval.
If not run: I can't commit with parity green.
