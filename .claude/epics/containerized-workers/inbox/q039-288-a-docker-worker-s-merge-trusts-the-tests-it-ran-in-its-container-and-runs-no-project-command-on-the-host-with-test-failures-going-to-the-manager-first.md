# Question q039: 288-a-docker-worker-s-merge-trusts-the-tests-it-ran-in-its-container-and-runs-no-project-command-on-the-host-with-test-failures-going-to-the-manager-first.md

- Task: 288-a-docker-worker-s-merge-trusts-the-tests-it-ran-in-its-container-and-runs-no-project-command-on-the-host-with-test-failures-going-to-the-manager-first.md
- Question file: /tmp/claude-1000/q288c.md
- Written: 2026-12-12T00:04:28.355Z
- From session: containerized-workers-288

# Blocked: worktree creation for task 288

Workflow Backend recorded and task claimed. `maestro-task-status.cjs worktree` stopped before any git step: /home/superadmin/gits/maestro/.git/config.lock is a leftover empty, read-only file (likely a sandbox placeholder). While it exists every git command that writes .git/config fails. Nothing was changed; the command did not delete it and I will not either.

What I need decided: the host removes it (`rm -f '/home/superadmin/gits/maestro/.git/config.lock'`, run on the host with no git command running), or tells me it is expected and how to proceed. I will re-run `worktree` once you say it is done.
