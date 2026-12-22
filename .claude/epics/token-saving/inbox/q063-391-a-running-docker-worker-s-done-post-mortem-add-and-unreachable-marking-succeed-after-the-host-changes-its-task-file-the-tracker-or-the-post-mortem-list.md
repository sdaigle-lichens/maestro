# Question q063: 391-a-running-docker-worker-s-done-post-mortem-add-and-unreachable-marking-succeed-after-the-host-changes-its-task-file-the-tracker-or-the-post-mortem-list.md

- Task: 391-a-running-docker-worker-s-done-post-mortem-add-and-unreachable-marking-succeed-after-the-host-changes-its-task-file-the-tracker-or-the-post-mortem-list.md
- Question file: /tmp/claude-1000/q391-refresh.md
- Written: 2026-12-22T13:19:56.179Z
- From session: token-saving-391

Task 391 is done (reviewed, tested); landing step 5 needs the host refresh before the commit stop.

1. Please run on the host, exactly (the worktree's own refresh, not the main checkout's):
   ! pnpm --dir /home/superadmin/gits/maestro-task-391 refresh:runtime
   and tell me when it ran (and its output if it failed). Unanswered: I wait; I cannot run it in the container.

2. My post-mortem-add was refused here as "out of date in this container" (post-mortem.json changed on the host; this container runs the pre-391 plugin, the very case 391 fixes). Please record these two items on the host, or tell me to skip them:
   - --topic "worker image lacks code-graph" --priority normal: the code-graph plugin's script is missing in the Docker worker container, so load-concept-skills (Step 1) failed and @scribe could not stamp the edited task-queue concept skill (stamp still owed on the host). Evidence: Cannot find module '/home/worker/.claude/plugins/marketplaces/code-graph/plugins/code-graph/scripts/code-graph.cjs'.
   - --topic "builder leaves stale comments" --priority low: @backend changed what a stamp holds but left two comments calling stamps empty; cost an extra scribe -> backend -> reviewer -> scribe loop for a comment-only fix. Evidence: scribe HANDOFF PARTIAL naming maestro-tasks.cjs:154-158 and shared-stamp.ts:1-6.
