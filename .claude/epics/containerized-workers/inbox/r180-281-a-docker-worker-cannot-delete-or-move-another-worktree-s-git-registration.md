# Report r180: 281-a-docker-worker-cannot-delete-or-move-another-worktree-s-git-registration.md

- Task: 281-a-docker-worker-cannot-delete-or-move-another-worktree-s-git-registration.md
- Written: 2026-12-10T18:59:30.682Z
- From session: containerized-workers-281

Merge request: task 281-a-docker-worker-cannot-delete-or-move-another-worktree-s-git-registration.md, commit defda2c283d33f3096dee84475b439da231d63bc on branch task-281.

Approval request: merge task-281 (tip defda2c2) into the default branch. The user's commit approval is recorded for the pre-commit tree; the committed tree is identical to it (no change after approval).

## Verified
- Commit defda2c283d33f3096dee84475b439da231d63bc contains exactly the tree on which `just verify` exited 0 (verify passed) after the user's refresh:runtime; parity.test.ts and worktree-merge.test.ts pass (61 tests).
- No rebase was run in the container (stale default branch); the host merge integrates newer commits. The plugin is at 0.16.48 on the branch; if the host default branch has moved past 0.16.47, the merger must re-check the version bump.
- Earlier load-only failures (6) pass on rerun and did not recur.

## Owed before the merge: criterion 3 (live check in a real container), for the user on the host
1. Start a docker worker for a task with a sibling worktree next to it, e.g. git worktree add ../maestro-task-999 -b task-999
2. In the worker's container: git worktree prune ; git worktree remove ../maestro-task-999 ; git worktree move ../maestro-task-999 /tmp/x . All must fail, and on the host ls .git/worktrees must still list maestro-task-999.
3. In the worker's own worktree: git commit, git rebase and git reset must still work.
4. In the container: git config gc.worktreePruneExpire must print never.
5. Edit the worker worktree's .git file to point at the sibling's .git/worktrees entry and relaunch: the launcher must refuse and no agent starts.

## Host merge command
! CLAUDE_PROJECT_DIR='/home/superadmin/gits/maestro' node '/home/superadmin/gits/maestro/.claude/scripts/maestro-task-status.cjs' merge '281-a-docker-worker-cannot-delete-or-move-another-worktree-s-git-registration.md'

Reviewer warnings: none open (the .git-file hardening was fixed in round 3; the numeric-suffix name collision is refused, fail-closed).
