# Question q035: 256-a-docker-worker-cannot-write-into-the-main-checkout-except-its-shared-records-and-its-scribe-stamp-lands-in-its-own-worktree.md

- Task: 256-a-docker-worker-cannot-write-into-the-main-checkout-except-its-shared-records-and-its-scribe-stamp-lands-in-its-own-worktree.md
- Question file: /tmp/claude-1000/q256-refresh.md
- Written: 2026-12-11T18:40:36.081Z
- From session: containerized-workers-256

# Host refresh request (task 256)

The plugin changes are complete (all path steps done; reviewer passed). Please have the user run this on the HOST, then tell me when it has run:

    ! pnpm --dir /home/superadmin/gits/maestro-task-256 refresh:runtime

After that I re-run test/core/parity.test.ts and the full verification (two parity reds are expected until then) and only then send the commit request with the green result.

Also for your report, the live-container check (Docker is unavailable in the worker) is handed over after landing; the commands and expected results are in my final report.
