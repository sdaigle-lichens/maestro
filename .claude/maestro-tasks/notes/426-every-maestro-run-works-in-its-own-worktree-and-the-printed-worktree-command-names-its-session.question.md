# Task 426: host runtime refresh needed before the commit stop

Blocked: the parity test and the .claude/scripts mirror need a runtime refresh, which a containerized worker must not run.
Ask: please have the user run on the HOST, exactly:

! pnpm --dir /Users/samuel-d/Documents/gits/maestro-task-426 refresh:runtime

Then reply that it ran. I will re-run the parity test and the affected tests, then file the commit approval request.
If unanswered: I wait; no commit is requested before the parity test runs.