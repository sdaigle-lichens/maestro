# Question q057: 327-the-epic-manager-closes-a-merged-docker-worker-s-pane-itself-because-close-worker-can-read-the-host-launch-record-from-the-manager-s-sandbox.md

- Task: 327-the-epic-manager-closes-a-merged-docker-worker-s-pane-itself-because-close-worker-can-read-the-host-launch-record-from-the-manager-s-sandbox.md
- Question file: /tmp/claude-501/q327-refresh2.md
- Written: 2026-12-17T15:52:25.533Z
- From session: containerized-workers-327

# Task 327 merge turn: host refresh:runtime needed again (once)

I merged 94df9cd3 into task-327. The only conflict was the generated scribe-output/workers-and-landing.ast.json, which I resolved by re-running code-graph extract and apply. I bumped plugin.json to 0.16.101 and rebuilt the plugin libs. The merge commit is not made yet: I am holding it so the refreshed mirrors and the maestro.json runtimeVersion go into that same commit, under the r280 commit approval.

Please have the user run this exactly once, on the host:

! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-327 refresh:runtime

What I need: a reply once it has run. I will then re-run parity, commit the merge, and run the tested full suite with --base 94df9cd3.
