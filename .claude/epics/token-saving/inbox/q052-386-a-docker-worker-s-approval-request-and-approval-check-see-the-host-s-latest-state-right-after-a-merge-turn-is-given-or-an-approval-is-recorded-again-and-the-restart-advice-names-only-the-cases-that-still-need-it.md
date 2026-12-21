# Question q052: 386-a-docker-worker-s-approval-request-and-approval-check-see-the-host-s-latest-state-right-after-a-merge-turn-is-given-or-an-approval-is-recorded-again-and-the-restart-advice-names-only-the-cases-that-still-need-it.md

- Task: 386-a-docker-worker-s-approval-request-and-approval-check-see-the-host-s-latest-state-right-after-a-merge-turn-is-given-or-an-approval-is-recorded-again-and-the-restart-advice-names-only-the-cases-that-still-need-it.md
- Question file: /tmp/claude-1000/q386-refresh.md
- Written: 2026-12-21T19:05:58.081Z
- From session: token-saving-386

Task 386 is done and its plugin changes are complete (plugin.json 0.16.144). Before the commit stop, please have the user run this once on the host:

! pnpm --dir /home/superadmin/gits/maestro-task-386 refresh:runtime

It refreshes the worktree's .claude/scripts mirrors, which are read-only in this container. Only the two parity mirror tests fail until then. Please reply once it has run; I will then re-run the parity test and the affected tests and ask for the commit approval.
