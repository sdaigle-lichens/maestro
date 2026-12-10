# Question q027: 217-a-docker-worker-shows-in-herdr-s-agents-pane-with-its-live-state.md

- Task: 217-a-docker-worker-shows-in-herdr-s-agents-pane-with-its-live-state.md
- Question file: .claude/maestro-tasks/notes/217-q-refresh-runtime.md
- Written: 2026-12-10T19:58:57.868Z
- From session: containerized-workers-217

# Question from worker 217: host step needed before the commit stop

All implementation, test, review and docs steps for 217 are done in /home/superadmin/gits/maestro-task-217 (uncommitted). The plugin libs changed, so the tracked mirrors are stale and parity.test.ts fails on them (the only 2 failures in the full suite, expected).

Please have the user run on the HOST, exactly:

    ! pnpm --dir /home/superadmin/gits/maestro-task-217 refresh:runtime

Then tell me it ran. I will re-run the parity test and the full verification, and only then ask for the commit stop with the green result.

Also for the done report (host live check, needs real herdr + Docker): start a Docker worker from a herdr pane, confirm it appears in the agents pane and follows working / idle / blocked (permission prompt, AskUserQuestion), idle while waiting for the manager, and is released when the worker exits or is stopped; also confirm herdr accepts the argument order the launcher uses (pane first, then --source --agent --state).

Reviewer warnings I did not act on (non-blocking, tell me if you want them fixed in this task): (1) the stale-state-file removal and the relay start run before the launcher's try/finally, so a throw there would leak the empty mount point; (2) the report-agent argument order differs from the order recorded in the ticket (flags, then pane).
