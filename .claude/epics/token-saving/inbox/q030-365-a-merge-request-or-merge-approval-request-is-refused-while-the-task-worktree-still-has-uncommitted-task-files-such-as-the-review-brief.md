# Question q030: 365-a-merge-request-or-merge-approval-request-is-refused-while-the-task-worktree-still-has-uncommitted-task-files-such-as-the-review-brief.md

- Task: 365-a-merge-request-or-merge-approval-request-is-refused-while-the-task-worktree-still-has-uncommitted-task-files-such-as-the-review-brief.md
- Question file: /tmp/claude-501/task-365-refresh-q2.md
- Written: 2026-12-19T15:00:32.473Z
- From session: token-saving-365

Merge turn, task 365: merged 73acab24 cleanly (merge commit 201d437e); rebuilt libs are byte-identical to the merged ones. Bumped plugins/maestro/.claude-plugin/plugin.json 0.16.128 -> 0.16.129 (uncommitted). That plugin change needs the host to run exactly:

! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-365 refresh:runtime

(expected to change at least .claude/maestro.json runtimeVersion). Once it ran I re-run parity + affected tests, then ask for the commit approval of the bump commit, then run tested --base 73acab24.
