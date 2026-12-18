# Report r310: 330-the-epic-manager-lands-and-cleans-up-a-merged-docker-worker-itself-so-the-user-is-asked-only-for-the-approvals-that-need-them.md

- Task: 330-the-epic-manager-lands-and-cleans-up-a-merged-docker-worker-itself-so-the-user-is-asked-only-for-the-approvals-that-need-them.md
- Written: 2026-12-17T18:28:40.563Z
- From session: containerized-workers-330

Approval request: commit stop for task 330 (330-the-epic-manager-lands-and-cleans-up-a-merged-docker-worker-itself-so-the-user-is-asked-only-for-the-approvals-that-need-them.md), the routed fix for r309, on HEAD 41a58f99dfd46781ef4626fc4f2c1c5d99797a38 (9c50fd86 merged with ce82511a). The existing record covers 9c50fd86 only, so approval-check refuses this commit as wrong-commit.

The change to commit is one test file only: apps/maestro/test/core/container-task-status-189.test.ts, whose stale pin now expects the docker-merge done text. The assertion is kept and no code changed. That file passes 15/15 and lint-file is clean.
Proposed message: "test(maestro): pin the docker-merge done text in the containerized done test (330)"
After the commit: tested again on base ce82511a.
