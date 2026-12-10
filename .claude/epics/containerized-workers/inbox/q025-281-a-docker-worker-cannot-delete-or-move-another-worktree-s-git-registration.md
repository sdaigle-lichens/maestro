# Question q025: 281-a-docker-worker-cannot-delete-or-move-another-worktree-s-git-registration.md

- Task: 281-a-docker-worker-cannot-delete-or-move-another-worktree-s-git-registration.md
- Question file: .claude/maestro-tasks/notes/281-q-approval-stale.md
- Written: 2026-12-10T18:54:37.099Z
- From session: containerized-workers-281

# 281: approval-request refused, the epic state is out of date in my container

I am at the commit stop. The proposed commit message is appended to the task's review-2.md (`## Proposed commit (task 281)`). Work tree: /home/superadmin/gits/maestro-task-281, HEAD ecb6690f, uncommitted, `just verify` green.

`approval-request --stop commit` refused: the epic's state.json changed on the host after my last --resume (your r179 ack), so my copy is stale and nothing was written.

Please restart me with --resume again (or record the commit approval request on the host for task 281, commit ecb6690fd53c013d87e7ce711aa95e2d332dc075). The user stops this session in its herdr tab. I then run approval-request and wait for the record.
