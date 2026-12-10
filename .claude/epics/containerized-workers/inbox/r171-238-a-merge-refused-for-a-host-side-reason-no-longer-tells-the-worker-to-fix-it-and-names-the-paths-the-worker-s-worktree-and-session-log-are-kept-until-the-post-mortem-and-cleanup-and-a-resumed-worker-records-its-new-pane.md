# Report r171: 238-a-merge-refused-for-a-host-side-reason-no-longer-tells-the-worker-to-fix-it-and-names-the-paths-the-worker-s-worktree-and-session-log-are-kept-until-the-post-mortem-and-cleanup-and-a-resumed-worker-records-its-new-pane.md

- Task: 238-a-merge-refused-for-a-host-side-reason-no-longer-tells-the-worker-to-fix-it-and-names-the-paths-the-worker-s-worktree-and-session-log-are-kept-until-the-post-mortem-and-cleanup-and-a-resumed-worker-records-its-new-pane.md
- Written: 2026-12-10T14:56:17.416Z
- From session: containerized-workers-238

Done report for task 238-a-merge-refused-for-a-host-side-reason-no-longer-tells-the-worker-to-fix-it-and-names-the-paths-the-worker-s-worktree-and-session-log-are-kept-until-the-post-mortem-and-cleanup-and-a-resumed-worker-records-its-new-pane.md

Outcome: all three points landed on task-238, commit ef44bcbe4462e6e1f4f0132cff1149ee1cc40948 (rebased onto main a8919620, plugin 0.16.45, libs rebuilt, refresh:runtime run).
Verified: full just verify exit 0 on the rebased tree before the commit (scribe edited docs only afterwards); parity.test.ts 44/44 on the final tree.
1. Host/main-checkout refusals send the worker nothing; worker-fixable ones (uncommitted worktree paths, conflict, task not done) message it with exact paths; the manager's output names the paths in both cases.
2. merge and mark-merged keep the worktree and branch while the worker is recorded; finish-worker removes them (keeps and names a dirty or unmerged one).
3. Resumed Docker launch records its pane (--pane, else HERDR_PANE_ID); verdict then reaches the new pane (unit level).
Findings: HERDR_PANE_ID is unverified against herdr (--pane/add-worker --pane still works). Not covered: review-verdict CLI end to end after a resume; finish-worker after a squash/PR merge keeps the worktree by design.
Post-mortem notes: the backend subagent ended with a non-route label 'HANDOFF: done' and then stalled ~30 min on a resumed full suite (I stopped it and ran verify myself); tester's full run flaked once on team-meeting-hooks and claimed a direction I never gave. Test files run near the 5s timeout under load.
Suggested ticket changes: none.
