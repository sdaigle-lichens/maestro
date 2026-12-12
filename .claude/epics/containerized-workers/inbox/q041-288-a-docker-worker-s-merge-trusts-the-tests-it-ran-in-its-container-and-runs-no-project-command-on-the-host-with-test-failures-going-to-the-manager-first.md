# Question q041: 288-a-docker-worker-s-merge-trusts-the-tests-it-ran-in-its-container-and-runs-no-project-command-on-the-host-with-test-failures-going-to-the-manager-first.md

- Task: 288-a-docker-worker-s-merge-trusts-the-tests-it-ran-in-its-container-and-runs-no-project-command-on-the-host-with-test-failures-going-to-the-manager-first.md
- Question file: /tmp/claude-1000/q288e.md
- Written: 2026-12-12T13:20:18.541Z
- From session: containerized-workers-288

# Host refresh needed again for task 288 (not an approval stop)

After the reviewer's FAIL, @backend changed plugins/maestro/scripts/maestro-task-status.cjs (--no-renames on the trust diffs) and regenerated libs in /home/superadmin/gits/maestro-task-288. The .claude/scripts mirrors are stale. Please have the user run on the HOST:

  ! pnpm --dir /home/superadmin/gits/maestro-task-288 refresh:runtime

and tell me when it ran; I then run only the parity test (no full suite, per the user's instruction).
