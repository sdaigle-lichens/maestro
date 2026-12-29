# 420: host refresh needed before the commit stop

Please have the user run this on the host (land-the-task step 5, containerized worker: .claude/scripts is read-only here):

! pnpm --dir /Users/samuel-d/Documents/gits/maestro-task-420 refresh:runtime

Reply once it has run (with its last lines). I then re-run the parity test and the affected tests, then reach the commit stop.
