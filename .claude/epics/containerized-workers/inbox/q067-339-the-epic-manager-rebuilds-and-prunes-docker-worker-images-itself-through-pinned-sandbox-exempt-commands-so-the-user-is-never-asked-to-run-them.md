# Question q067: 339-the-epic-manager-rebuilds-and-prunes-docker-worker-images-itself-through-pinned-sandbox-exempt-commands-so-the-user-is-never-asked-to-run-them.md

- Task: 339-the-epic-manager-rebuilds-and-prunes-docker-worker-images-itself-through-pinned-sandbox-exempt-commands-so-the-user-is-never-asked-to-run-them.md
- Question file: .claude/maestro-tasks/notes/339-refresh-request.md
- Written: 2026-12-17T19:50:48.075Z
- From session: containerized-workers-339

# Task 339: host refresh needed before the commit stop

Task 339's plugin changes are complete: the libs are rebuilt and plugin.json is at 0.16.108. Please ask the user to run this on the HOST:

! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-339 refresh:runtime

Why: `.claude/scripts` and `.claude/settings.json` are read-only in this container. The parity test fails only because those mirrors are stale.

Without it: I can't present a green parity result at the commit stop, and I'm waiting before asking for the commit approval.

Once it has run, I'll re-run the parity test and the affected tests, then send the commit request.
