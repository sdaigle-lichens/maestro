# Question q091: 420-a-landing-in-a-sandboxed-session-verifies-once-and-needs-no-improvised-script.md

- Task: 420-a-landing-in-a-sandboxed-session-verifies-once-and-needs-no-improvised-script.md
- Question file: .claude/maestro-tasks/notes/420-a-landing-in-a-sandboxed-session-verifies-once-and-needs-no-improvised-script.refresh-question.md
- Written: 2026-12-28T13:02:59.213Z
- From session: token-saving-420

# 420: host refresh needed before the commit stop

Please have the user run this on the host (land-the-task step 5, containerized worker: .claude/scripts is read-only here):

! pnpm --dir /Users/samuel-d/Documents/gits/maestro-task-420 refresh:runtime

Reply once it has run (with its last lines). I then re-run the parity test and the affected tests, then reach the commit stop.
