# Question q014: 273-the-docker-worker-image-provides-git-2-42-or-later-and-the-extra-node-versions-a-project-declares-so-a-project-s-suite-can-be-green-in-the-container.md

- Task: 273-the-docker-worker-image-provides-git-2-42-or-later-and-the-extra-node-versions-a-project-declares-so-a-project-s-suite-can-be-green-in-the-container.md
- Question file: /tmp/claude-1000/q273.md
- Written: 2026-12-08T20:11:00.796Z
- From session: containerized-workers-273

Task 273: the code and plugin version 0.16.44 are done in the worktree and the manager review is on-track. Before the @test step I need the host to refresh the mirrors; without it two tests in parity.test.ts stay red and the suite cannot be green.

Please have the user run on the HOST (note: the task worktree path, not the main checkout):
! pnpm --dir /home/superadmin/gits/maestro-task-273 refresh:runtime

I will wait for the word that it ran, then re-run the parity test and the full verification, then dispatch @test.
