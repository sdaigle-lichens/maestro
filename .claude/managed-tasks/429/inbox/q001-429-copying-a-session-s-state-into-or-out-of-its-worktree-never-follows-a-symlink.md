# Question q001: 429-copying-a-session-s-state-into-or-out-of-its-worktree-never-follows-a-symlink.md

- Task: 429-copying-a-session-s-state-into-or-out-of-its-worktree-never-follows-a-symlink.md
- Question file: .claude/maestro-tasks/notes/429-copying-a-session-s-state-into-or-out-of-its-worktree-never-follows-a-symlink.question.md
- Written: 2026-12-29T01:47:07.926Z
- From session: task-429

# 429: host runtime refresh needed before the commit stop

Blocked: landing step 5. The plugin changes are complete (code, tests, docs, plugin.json patch bump; cold review, review and test passed, uncommitted over 507d852e). A container cannot refresh .claude/scripts. Three tests fail only because those mirrors are out of date: parity 066 and 087, and worktree-merge 076.

Needed: run this on the HOST and reply when it has run:

    ! pnpm --dir /Users/samuel-d/Documents/gits/maestro-task-429 refresh:runtime

(Not plain `pnpm refresh:runtime`, which would refresh the main checkout.)

Then I rerun parity and the affected tests, and ask for the commit approval.
Also needed at the landing: the sandbox-skipped tests run on the host with the project's documented line, pointed at /Users/samuel-d/Documents/gits/maestro-task-429. I'll give the exact line after the refresh.
If unanswered: I wait; nothing is committed.
