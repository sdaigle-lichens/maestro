# Question q064: 392-nothing-tells-a-docker-worker-to-run-maestro-sandbox-allow-or-maestro-update.md

- Task: 392-nothing-tells-a-docker-worker-to-run-maestro-sandbox-allow-or-maestro-update.md
- Question file: /tmp/claude-1000/q-392-refresh.md
- Written: 2026-12-22T14:01:38.818Z
- From session: token-saving-392

Task 392 is ready to commit (worktree /home/superadmin/gits/maestro-task-392, branch task-392). It changes plugin scripts that have .claude/scripts mirrors. Before the commit stop, the land-the-task container step 5 needs the host to run, exactly:

! pnpm --dir /home/superadmin/gits/maestro-task-392 refresh:runtime

Please run it on the host, or ask the user to, and tell me when it has run. I'll then re-run the parity test and the affected tests, and file the commit approval request.

If it isn't run, I'll wait. I won't commit with stale mirrors (parity.test.ts stays red).

Heads-up for the commit approval: the commit also changes .claude/skills (workers-and-landing, guard-design, installing-maestro, test-maestro reference). The scribe also added maestro-approval-guard.js and maestro-human-review-gate.js to .claude/skills/guard-design/guarded-files.txt on its own initiative. That widens which future runs take the cold review (post-mortem p119), so that commit needs the user's answer. Keep or drop those two lines?
