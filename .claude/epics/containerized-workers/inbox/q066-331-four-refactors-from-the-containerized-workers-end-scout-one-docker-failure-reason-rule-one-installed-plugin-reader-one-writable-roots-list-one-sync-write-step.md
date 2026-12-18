# Question q066: 331-four-refactors-from-the-containerized-workers-end-scout-one-docker-failure-reason-rule-one-installed-plugin-reader-one-writable-roots-list-one-sync-write-step.md

- Task: 331-four-refactors-from-the-containerized-workers-end-scout-one-docker-failure-reason-rule-one-installed-plugin-reader-one-writable-roots-list-one-sync-write-step.md
- Question file: .claude/maestro-tasks/notes/331-refresh-request.md
- Written: 2026-12-17T19:03:12.205Z
- From session: containerized-workers-331

# Task 331: host refresh:runtime needed

The plugin changes for task 331 are complete and reviewed (plugin 0.16.107; the rebuilt libs are maestro-epic, maestro-session, maestro-skill-availability and maestro-worker-runtime, plus the hand-written plugins/maestro/scripts/maestro-epic.cjs). This container can't write .claude/scripts, so please ask the user to run this on the HOST:

! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-331 refresh:runtime

Until it runs, the parity test's two stale-copy checks fail (maestro-session.cjs and maestro-epic.cjs mirrors); all other affected tests pass. Once it has run, I'll re-run the parity test and the affected tests, then ask for the commit stop.

What I need decided: please confirm once the user has run it.
