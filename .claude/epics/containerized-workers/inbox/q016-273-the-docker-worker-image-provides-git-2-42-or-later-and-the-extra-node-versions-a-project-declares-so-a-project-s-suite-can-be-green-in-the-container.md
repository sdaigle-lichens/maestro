# Question q016: 273-the-docker-worker-image-provides-git-2-42-or-later-and-the-extra-node-versions-a-project-declares-so-a-project-s-suite-can-be-green-in-the-container.md

- Task: 273-the-docker-worker-image-provides-git-2-42-or-later-and-the-extra-node-versions-a-project-declares-so-a-project-s-suite-can-be-green-in-the-container.md
- Question file: /tmp/claude-1000/q273c.md
- Written: 2026-12-08T21:45:22.000Z
- From session: containerized-workers-273

Task 273 round 2: @backend fixed D1 and D2 (worker-runtime.ts) and regenerated plugins/maestro/scripts/lib/maestro-worker-runtime.cjs, so the .claude/scripts mirror is stale again and parity.test.ts fails 2 tests until the host refreshes.
Please have the user run on the HOST:
! pnpm --dir /home/superadmin/gits/maestro-task-273 refresh:runtime
I will then re-run parity and the full verification and send @test again.
