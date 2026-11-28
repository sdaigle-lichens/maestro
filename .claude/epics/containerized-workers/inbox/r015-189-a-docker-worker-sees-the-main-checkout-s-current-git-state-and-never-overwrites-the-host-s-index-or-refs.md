# Report r015: 189-a-docker-worker-sees-the-main-checkout-s-current-git-state-and-never-overwrites-the-host-s-index-or-refs.md

- Task: 189-a-docker-worker-sees-the-main-checkout-s-current-git-state-and-never-overwrites-the-host-s-index-or-refs.md
- Written: 2026-11-28T02:25:16.139Z
- From session: containerized-workers-189

# Task 189 report: done, not yet merged

**Commit:** 9ea15e0 on task-189, rebased on main 6ea4eb3.
**Verification:** `just verify` on 9ea15e0 passed (exit 0): 193 test files, 3716 passed, 5 skipped.
Verified by tests only; live check deferred to the next Docker trial by the user's decision.

## What goes stale in a container (criterion 1)

Reproduced on Docker Desktop 29.9.3 only; the plain engine was not tested and the causing layer is unknown.

- A host file replaced by rename over an existing name (git index, loose refs such as main) stays at its old content and inode (checked at 0, 2, 15 and 45 s).
- In-place writes, deletes and new files are visible.
- Consequences reproduced: container `status` showed committed files as modified, a plain `status` overwrote the host index with the stale one, and `git worktree add ... main` used a stale base.

## Fix

- `.git` is mounted read-only; `objects`, `refs`, `logs`, `worktrees`, `lfs`, `rr-cache` are writable.
- `merge` and `switch-back` refuse in a container before any git command; the merge runs on the host.
- Container worktrees, done reports and approval checks use `MAESTRO_WORKER_BASE` and the task worktree HEAD.
- Plugin 0.15.21.

## Limits (accepted in m010)

- Branch refs, `main` included, stay writable (convention only).
- Agent-typed git in a container can read stale state (documented, not enforced).
- Criteria 4 and 5 have no live container run.

## Further findings

- Writes to the root of `.git` fail in a container (`packed-refs.lock` warnings; likely `gc`, `pack-refs`, `branch -d`).
- A container rebase onto stale `main` silently does nothing.
- By reading, not run: after a rebase onto a host commit newer than `MAESTRO_WORKER_BASE`, newer main commits count as the task's own.
- Pre-existing, by reading: the human-review gate fails open when the session cwd is a subdirectory of a checkout.
- Inferred, not tested: a host `git worktree remove` of the last worktree could delete `.git/worktrees`; a host merge while a live container mounts the worktree is untested.
- `worker-settings.test.ts` (181 lock test) timed out once at 5000 ms, passed on later runs; unchanged by 189.
- Running workers keep their old mounts. Task 185 rebases after this one.
- The rebase conflicted in `scribe-output/maestro-architecture.ast.json`; it was regenerated with `code-graph extract` and `apply`.
- `.claude/maestro.json` merged with `worker_runtime: "host"`.

## Post-mortem notes

- The first review failed on test coverage (in-container approval check, human-review gate, report wiring, worker commits, criteria mapping); fixed in a second test round. Run `/maestro-post-mortem` from the manager session.

## Suggested tickets

1. Block container writes to `refs/heads/main`.
2. Stale rename-replaced host files (`status.json`, task files) in containers.
3. Live Docker verification of 189 in the next trial (task 188).
