# 212: can a containerized worker rebase its own branch?

Yes, technically. No, by policy: no skill asks a containerized worker to rebase or to bump a version.

How it was established (inside the docker worker for task 212, base 53b04166):

- Launcher: worker-runtime.ts mounts .git/objects, .git/refs, .git/logs, .git/lfs, .git/rr-cache writable, plus the worker's own .git/worktrees/<name>. refGuardScript (the reference-transaction hook) allows ref updates to refs/heads/$MAESTRO_WORKER_BRANCH. REF_GUARD_LOCK_NOTE explains the harmless "Unable to create packed-refs.lock: Read-only file system".
- Live probe: `git rebase 53b04166...` on a detached HEAD printed "Successfully rebased and updated detached HEAD"; `git rebase` on task-212 printed "Current branch task-212 is up to date"; `git update-ref refs/heads/task-212 <same sha>` succeeded.
- Not probed with new commits: committing in the probe session is blocked by the landing gate.
- A sandboxed MANAGER cannot rebase (.git/worktrees is read-only). merge, switch-back and rebase of maestro-task-status.cjs refuse in a container.

SUPERSEDED by task 288 (n014): the one permitted container rebase is the merge turn's (the manager hands over a default-branch SHA, the worker brings it in and runs `tested`). The rules below apply outside the merge turn.

Policy the skills now agree on (land-the-task, maestro-manager; the orchestrator template already says only that own commits and rebases work):

- A containerized worker is never asked to rebase or bump in its container: a rebase or bump is a new commit and a second approval, and its MAESTRO_WORKER_BASE can be stale.
- The host rebases in the merge turn, planned by merge-plan (BEHIND n <base> merges=conflicts; steps rebase-start and rebase-continue; at most two ! commands). "Whoever merges bumps" is the epic merge-plan wording.
- Task 288 (blocked by 212) adds the one exception. It can rely on this: the container CAN rebase its own branch, and nothing in 212 asks it to.
