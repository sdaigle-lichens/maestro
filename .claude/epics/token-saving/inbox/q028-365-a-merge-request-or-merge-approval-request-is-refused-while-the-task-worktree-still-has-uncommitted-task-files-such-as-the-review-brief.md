# Question q028: 365-a-merge-request-or-merge-approval-request-is-refused-while-the-task-worktree-still-has-uncommitted-task-files-such-as-the-review-brief.md

- Task: 365-a-merge-request-or-merge-approval-request-is-refused-while-the-task-worktree-still-has-uncommitted-task-files-such-as-the-review-brief.md
- Question file: /tmp/claude-501/task-365-refresh-q.md
- Written: 2026-12-19T14:43:13.200Z
- From session: token-saving-365

Refresh request (task 365, before the commit stop): the plugin change is complete (libs rebuilt, plugin.json 0.16.128). This docker worker cannot write .claude/scripts, so please have the host run exactly:

! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-365 refresh:runtime

Until it runs, parity.test.ts (2 mirror cases) and worktree-merge.test.ts 076 byte-identity fail; everything else affected is green. If unanswered I wait; once you say it ran I re-run the parity and affected tests, then send the commit approval request.
