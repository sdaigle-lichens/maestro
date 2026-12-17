# Question q064: 329-a-docker-worker-launched-today-gets-a-ready-worktree-and-passes-guard-once-321-in-its-container-as-workers-launched-before-324-merged-did.md

- Task: 329-a-docker-worker-launched-today-gets-a-ready-worktree-and-passes-guard-once-321-in-its-container-as-workers-launched-before-324-merged-did.md
- Question file: .claude/maestro-tasks/notes/329-refresh-request.md
- Written: 2026-12-17T16:55:33.359Z
- From session: containerized-workers-329

# Task 329: please relay a mirror refresh to the user

The plugin changes for task 329 are complete and reviewed (plugin 0.16.103; libs rebuilt). This container cannot write .claude/scripts or .claude/settings.json, so the user needs to run, on the host, exactly:

! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-329 refresh:runtime

Until it runs, test/core/parity.test.ts fails only its 2 .claude/scripts mirror checks (3 stale files); every other affected test is green. Once it has run, I re-run parity and the affected tests, then send the commit approval request.

What I need decided: confirm when the command has run (or say if it should not).
