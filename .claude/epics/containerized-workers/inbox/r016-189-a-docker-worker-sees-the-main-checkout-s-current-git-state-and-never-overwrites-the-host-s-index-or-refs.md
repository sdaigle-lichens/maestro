# Report r016: 189-a-docker-worker-sees-the-main-checkout-s-current-git-state-and-never-overwrites-the-host-s-index-or-refs.md

- Task: 189-a-docker-worker-sees-the-main-checkout-s-current-git-state-and-never-overwrites-the-host-s-index-or-refs.md
- Written: 2026-11-28T02:35:36.866Z
- From session: containerized-workers-189

# Task 189 report: merged

**Merge commit:** c0764c2 on main (task commit 9ea15e0), merged by the user after approving it.
**Verification:** `just verify` on c0764c2 passed (exit 0): 193 test files, 3716 passed, 5 skipped.
Verified by tests only; live check deferred to the next Docker trial by the user's decision.

- f6d3f47 was committed on main before the merge (`scribe-output/.update-skills.head`).
- The task worktree and branch are gone.
- Not pushed.
- Running workers keep the old mounts until restarted.
- Limits and suggested tickets: see r015.
