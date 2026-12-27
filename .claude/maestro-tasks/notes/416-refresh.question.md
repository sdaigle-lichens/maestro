# 416: host refresh needed before the commit

Please run this on the host, in the 416 worktree:

! pnpm --dir /Users/samuel-d/Documents/gits/maestro-task-416 refresh:runtime

Why: the plugin changes are complete, and the container can't write `.claude/scripts`. Until this runs, parity.test.ts fails 2 checks, both from the stale copies.
What I do next: re-run the parity test and the affected tests, then request the commit approval.
If not run: I can't commit with parity green.
