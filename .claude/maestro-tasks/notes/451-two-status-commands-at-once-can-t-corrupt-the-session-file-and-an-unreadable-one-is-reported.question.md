# 451: host refresh needed before the commit stop

Blocked: land-the-task step 5. Plugin changes are complete and reviewed. The .claude/scripts mirrors in the worktree are stale, so parity.test.ts 066/087 fail. A containerized worker must never run pnpm refresh:runtime.

Ask: please have the user run this on the HOST, then reply that it ran:

! pnpm --dir /Users/samuel-d/Documents/gits/maestro-task-451 refresh:runtime

(Not plain `pnpm refresh:runtime`: that would refresh the main checkout.)

After it: I rerun parity.test.ts and just affected-tests in the worktree, then request the commit approval for branch task-451.
If unanswered: I wait; no commit request until parity is green.
