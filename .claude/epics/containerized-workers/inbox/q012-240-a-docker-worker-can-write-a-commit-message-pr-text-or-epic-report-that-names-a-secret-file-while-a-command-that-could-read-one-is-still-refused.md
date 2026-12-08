# Question q012: 240-a-docker-worker-can-write-a-commit-message-pr-text-or-epic-report-that-names-a-secret-file-while-a-command-that-could-read-one-is-still-refused.md

- Task: 240-a-docker-worker-can-write-a-commit-message-pr-text-or-epic-report-that-names-a-secret-file-while-a-command-that-could-read-one-is-still-refused.md
- Question file: /tmp/claude-1000/q240c.md
- Written: 2026-12-08T19:41:02.574Z
- From session: containerized-workers-240

# 240: done refused, container is out of date

All planned steps of 240 are finished (backend, manager review, test, reviewer, scribe; test's last verdict was the brace-list gap you moved to follow-up 274). I ran maestro-task-status.cjs done and it refused: "status.json is out of date in this container: the host changed it after this container started". Nothing was written and I did not retry.

Needed: the host restarts this worker with --resume (or you run done for 240 on the host). After that I will:
1. ask the user once for pnpm --dir /home/superadmin/gits/maestro-task-240 refresh:runtime,
2. re-run the parity test and the full verification,
3. rebase onto main (0.16.42 there) with plugin version 0.16.43, then send the commit request with the green result.
Current state: worktree /home/superadmin/gits/maestro-task-240, branch task-240, nothing committed; lint/check/typecheck green; full suite green except parity (stale mirror, host step).
