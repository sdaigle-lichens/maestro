# Question q050: 292-a-docker-worker-starts-in-its-own-task-worktree-without-losing-the-guards-it-has-while-it-starts-in-the-main-checkout.md

- Task: 292-a-docker-worker-starts-in-its-own-task-worktree-without-losing-the-guards-it-has-while-it-starts-in-the-main-checkout.md
- Question file: /tmp/claude-501/292-q-refresh.md
- Written: 2026-12-16T20:53:07.916Z
- From session: containerized-workers-292

# Question for task 292: second host refresh needed

The reviewer found 3 defects (symlinked overlay targets, fail-open tracked check, env pins); @backend fixed them and regenerated plugins/maestro/scripts/lib/maestro-worker-runtime.cjs and edited maestro-worker-runtime.cjs, so the .claude/scripts mirrors are stale again and parity.test.ts is red until the host refreshes. @test and @reviewer run now on the new code (parity excluded). Please have the user run on the host again:

! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-292 refresh:runtime

and tell me when it ran; I rerun parity then. This is the last refresh unless the second review finds more.
