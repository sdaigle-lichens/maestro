# Report r309: 330-the-epic-manager-lands-and-cleans-up-a-merged-docker-worker-itself-so-the-user-is-asked-only-for-the-approvals-that-need-them.md

- Task: 330-the-epic-manager-lands-and-cleans-up-a-merged-docker-worker-itself-so-the-user-is-asked-only-for-the-approvals-that-need-them.md
- Written: 2026-12-17T18:27:45.402Z
- From session: containerized-workers-330

Suite red: task 330 (330-the-epic-manager-lands-and-cleans-up-a-merged-docker-worker-itself-so-the-user-is-asked-only-for-the-approvals-that-need-them.md), merge turn. tested on 41a58f99dfd46781ef4626fc4f2c1c5d99797a38 (task-330 = 9c50fd86 merged with ce82511a, clean merge, bookkeeping only) recorded RED.

pnpm verify: 1 failed | 9561 passed | 13 expected fail | 21 skipped (429 files, 1 failed). Log: /Users/samueldaigle/Documents/gits/maestro/.claude/logs/verify-20261217T182732.log

The failure: test/core/container-task-status-189.test.ts:276, "done in a containerized worker (189) > prints the host merge command for a worktree task". It pins the OLD done text ("the epic manager or the user merges it on the host: `node .claude/scripts/maestro-task-status.cjs excluded merge '002-b.md'`"). This task deliberately changed that text to name the docker-merge exclusion ("...the epic manager merges it with its docker-merge exclusion (merge-plan prints the step): `... excluded docker-merge '002-b.md'` (...; it prints the exact `!` line to run)"). That is p063's fix, so it isn't a regression in behaviour.

Classification: the worker's change broke a test (a stale pin the affected-test set missed). Proposed fix, one attempt: update that pin in container-task-status-189.test.ts to the new docker-merge text (a test edit only, no change to the code under test, no assertion dropped). Then commit it under the existing commit approval and run tested again on the same base.
Waiting for your routing; I'm not fixing or rerunning anything yet.
