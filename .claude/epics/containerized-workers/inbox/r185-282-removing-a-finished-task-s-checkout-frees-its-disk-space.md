# Report r185: 282-removing-a-finished-task-s-checkout-frees-its-disk-space.md

- Task: 282-removing-a-finished-task-s-checkout-frees-its-disk-space.md
- Written: 2026-12-10T21:06:59.538Z
- From session: containerized-workers-282

Approval request: commit for task 282-removing-a-finished-task-s-checkout-frees-its-disk-space.md

Stop: commit. Base commit (HEAD): f6ea3f02646a2932b9df451e7dfc8a664d81b1ee, on branch task-282 in /home/superadmin/gits/maestro-task-282. The work is uncommitted; review file: .claude/maestro-tasks/282-removing-a-finished-task-s-checkout-frees-its-disk-space.review.md (manager review m053 on-track).

Verification: host refresh:runtime ran; parity.test.ts green; `just verify` (lint, check, typecheck, full test suite) passed in the worktree after the docs were written.

Proposed commit message:
feat(landing): removing a finished task's checkout frees its disk space (282)

- merge/mark-merged: check the worktree is clean, delete its git-ignored files, then git worktree remove
- worker image rebuild prunes superseded images/containers, never the build cache; names prune --build-cache
- a task's container node_modules folder is marked with its task and removed through the existing removeWorkerModules on landing and on remove-worker
- sync/worktree/merge/mark-merged name a leftover empty read-only .git/config.lock and print rm -f for the user, never deleting it
- plugin 0.16.50, libs and mirrors regenerated, docs updated

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

Staged by path: the task's source, tests, plugin, regenerated libs, .claude/scripts mirrors, .claude/maestro.json (refresh output) and the four skill docs. Not staged: .claude/maestro-tasks/ and epic bookkeeping.
