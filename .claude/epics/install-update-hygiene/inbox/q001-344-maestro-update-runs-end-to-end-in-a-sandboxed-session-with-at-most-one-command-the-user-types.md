# Question q001: 344-maestro-update-runs-end-to-end-in-a-sandboxed-session-with-at-most-one-command-the-user-types.md

- Task: 344-maestro-update-runs-end-to-end-in-a-sandboxed-session-with-at-most-one-command-the-user-types.md
- Question file: .claude/maestro-tasks/notes/344-refresh-runtime-request.md
- Written: 2026-12-18T12:10:22.716Z
- From session: install-update-hygiene-344

# Task 344: host refresh needed before the commit stop

Task 344's plugin changes are complete and reviewed (uncommitted on task-344). The container cannot write .claude/scripts or .claude/settings.json, so please have the user run on the HOST:

! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-344 refresh:runtime

Reply when it has run (or paste its output). I will then re-run the parity test and the affected tests, and only then send the commit request.

If unanswered I wait; I will not commit with stale mirrors (parity.test.ts red for that reason only).
