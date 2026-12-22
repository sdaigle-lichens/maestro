# Question q062: 393-the-code-graph-plugin-s-scripts-load-in-a-docker-worker.md

- Task: 393-the-code-graph-plugin-s-scripts-load-in-a-docker-worker.md
- Question file: /tmp/claude-1000/393-refresh-question.md
- Written: 2026-12-22T03:18:56.642Z
- From session: token-saving-393

Task 393 is done: the code is reviewed and the docs are updated. Before the commit stop I need the host refresh of the plugin mirrors, because this container's .claude/scripts are read-only.

Please have the user run this on the host, exactly as written:

! pnpm --dir /home/superadmin/gits/maestro-task-393 refresh:runtime

Then reply once it has run. I will re-run the parity test and the affected tests before the commit request.
