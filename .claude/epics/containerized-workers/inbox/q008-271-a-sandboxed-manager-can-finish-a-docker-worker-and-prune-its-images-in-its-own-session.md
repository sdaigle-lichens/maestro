# Question q008: 271-a-sandboxed-manager-can-finish-a-docker-worker-and-prune-its-images-in-its-own-session.md

- Task: 271-a-sandboxed-manager-can-finish-a-docker-worker-and-prune-its-images-in-its-own-session.md
- Question file: /tmp/claude-1000/q271.md
- Written: 2026-12-08T16:51:05.465Z
- From session: containerized-workers-271

Task 271 plugin changes are complete (all steps incl. review done; full verify green except the two parity mirror tests that only need the host refresh). Please have the user run on the host, once, exactly:

! pnpm --dir /home/superadmin/gits/maestro-task-271 refresh:runtime

I will then re-run the parity test and the full verification and only then send the commit request. Please tell me when it has run.
