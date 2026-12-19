# Question q033: 371-post-mortem-review-prints-one-short-line-per-unreviewed-item-by-default-the-full-item-on-request-and-decided-items-move-to-an-archive-at-the-epic-end-boundary-without-reusing-ids.md

- Task: 371-post-mortem-review-prints-one-short-line-per-unreviewed-item-by-default-the-full-item-on-request-and-decided-items-move-to-an-archive-at-the-epic-end-boundary-without-reusing-ids.md
- Question file: /tmp/claude-501/q-371-refresh.md
- Written: 2026-12-19T15:40:39.013Z
- From session: token-saving-371

Task 371 needs the host refresh (manager note 3): its plugin changes are complete (libs rebuilt, plugin.json 0.16.131, maestro-epic.cjs usage changed). Please run on the HOST, in this task's worktree:

! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-371 refresh:runtime

If it is not run, I can't get the parity test green (066/087 are red only because the .claude/scripts mirrors are stale), and the commit stop waits. Once you say it has run, I re-run the parity test and the affected tests, then send the commit request through land-the-task (which merges main, rebuilds the libs and re-bumps plugin.json past 368's version, as your note 1 says).
