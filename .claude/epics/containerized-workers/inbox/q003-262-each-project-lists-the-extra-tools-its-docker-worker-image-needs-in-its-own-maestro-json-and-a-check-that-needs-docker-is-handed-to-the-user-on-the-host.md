# Question q003: 262-each-project-lists-the-extra-tools-its-docker-worker-image-needs-in-its-own-maestro-json-and-a-check-that-needs-docker-is-handed-to-the-user-on-the-host.md

- Task: 262-each-project-lists-the-extra-tools-its-docker-worker-image-needs-in-its-own-maestro-json-and-a-check-that-needs-docker-is-handed-to-the-user-on-the-host.md
- Question file: /tmp/claude-501/q262.md
- Written: 2026-12-07T18:29:34.691Z
- From session: containerized-workers-262

Task 262: code changes are complete (backend, frontend, manager review on-track). Before the @test step I need the host refresh so the parity test can pass. Please have the user run on the host, exactly:

! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-262 refresh:runtime

and tell me when it has run. I will then run the parity test and the full verification. Also outstanding later (user, host): the real image build proof (just --version 1.59.0; jq and cargo with a test worker_image setting); I will send exact commands with the commit request.
