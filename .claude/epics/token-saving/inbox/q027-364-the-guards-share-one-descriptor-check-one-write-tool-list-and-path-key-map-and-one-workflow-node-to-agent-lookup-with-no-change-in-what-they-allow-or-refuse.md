# Question q027: 364-the-guards-share-one-descriptor-check-one-write-tool-list-and-path-key-map-and-one-workflow-node-to-agent-lookup-with-no-change-in-what-they-allow-or-refuse.md

- Task: 364-the-guards-share-one-descriptor-check-one-write-tool-list-and-path-key-map-and-one-workflow-node-to-agent-lookup-with-no-change-in-what-they-allow-or-refuse.md
- Question file: /tmp/claude-501/task-364-refresh-question.md
- Written: 2026-12-19T14:37:56.016Z
- From session: token-saving-364

# Task 364: host refresh:runtime needed before the commit stop

The plugin changes are complete (libs rebuilt: maestro-session, maestro-epic, maestro-report-reconcile, maestro-rule-move; plugin.json 0.16.127 -> 0.16.128). The .claude/scripts mirrors are read-only in this container, so parity.test.ts fails only for the stale mirrors.

Please have the user run on the HOST, exactly:

! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-364 refresh:runtime

If unanswered: I wait and do not request the commit approval (parity would stay red only for the missing refresh). Once it has run, I re-run the parity test and the affected tests, then send the commit request.
