# Question q042: 288-a-docker-worker-s-merge-trusts-the-tests-it-ran-in-its-container-and-runs-no-project-command-on-the-host-with-test-failures-going-to-the-manager-first.md

- Task: 288-a-docker-worker-s-merge-trusts-the-tests-it-ran-in-its-container-and-runs-no-project-command-on-the-host-with-test-failures-going-to-the-manager-first.md
- Question file: /tmp/claude-1000/q288f.md
- Written: 2026-12-12T13:32:13.349Z
- From session: containerized-workers-288

# Blocked: done refused, status.json out of date in this container (task 288)

All plan steps are finished (@backend, manager review, @test, @reviewer, @scribe; parity 44/44 after the host refresh; the 01:27:56Z full run stands, later edits covered by targeted tests only). `maestro-task-status.cjs done` refused: "status.json is out of date in this container: the host changed it after this container started". Nothing was written. I will not retry or work around it.

What I need: restart this worker with --resume (it keeps the worktree /home/superadmin/gits/maestro-task-288, uncommitted work included), or run `done` on the host. Say which, and what I should do after (the commit request, report, and the landing steps follow).
