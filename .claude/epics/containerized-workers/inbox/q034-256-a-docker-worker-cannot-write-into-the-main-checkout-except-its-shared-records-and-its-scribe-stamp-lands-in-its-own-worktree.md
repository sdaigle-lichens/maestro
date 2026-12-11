# Question q034: 256-a-docker-worker-cannot-write-into-the-main-checkout-except-its-shared-records-and-its-scribe-stamp-lands-in-its-own-worktree.md

- Task: 256-a-docker-worker-cannot-write-into-the-main-checkout-except-its-shared-records-and-its-scribe-stamp-lands-in-its-own-worktree.md
- Question file: /tmp/claude-1000/q256.md
- Written: 2026-12-11T17:22:55.503Z
- From session: containerized-workers-256

# Question (task 256)

@backend ended HANDOFF: blocked. Implementation is done in the worktree (read-only main mount + SHARED_WRITABLE_DIRS, notes file, injected worktree note, version 0.16.52, libs rebuilt, docs). Its role rules forbid it from editing tests, so 5 existing tests broken by the new mounts (worker-runtime.test.ts x3, worker-git-mounts-189.test.ts, worker-runtime-cli.test.ts) and the new mount-list tests are left undone; parity needs the host refresh.

What I would otherwise assume: this is not an environment block. I continue the Backend path as written: manager review (direction brief), then @test updates/adds those tests and runs the suite, then @reviewer, @scribe. Say if you want something else (e.g. a different order).
