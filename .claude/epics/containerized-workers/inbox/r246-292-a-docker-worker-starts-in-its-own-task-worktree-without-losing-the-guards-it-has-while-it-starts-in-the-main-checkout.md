# Report r246: 292-a-docker-worker-starts-in-its-own-task-worktree-without-losing-the-guards-it-has-while-it-starts-in-the-main-checkout.md

- Task: 292-a-docker-worker-starts-in-its-own-task-worktree-without-losing-the-guards-it-has-while-it-starts-in-the-main-checkout.md
- Written: 2026-12-16T21:38:52.277Z
- From session: containerized-workers-292

# Task 292: the host failure is fixed, commit 0ffadf85 (on 07d77b78; base 5861f6ca already in the branch)

**Cause:** not the tmpdir realpath (the test already realpaths its temp folder). On the macOS host the long temp path (/private/var/folders/...) pushes the injected SubagentStart context over its budget, so the payload shapes move to a file (300) and the route line reads "write `path`" instead of "write this to `path`". The test's `shownRoute` helper only matched the second form. Linux's short /tmp path never goes over the budget. Reproduced here with MAESTRO_CONTEXT_BUDGET=6000: the old helper fails at that budget (1 failed, same test), the fixed one passes.

**Fix:** test only, `shownRoute` in host-worker-main-channels-294.test.ts now accepts both forms of the line; every assertion unchanged (still checks the path equals main's lane). Code unchanged.

**Run on 0ffadf85:** that file 18/18 pass at the default budget and at MAESTRO_CONTEXT_BUDGET=6000; `just lint-file` and `just format-file` clean. Full verification left to the landing: please have the user rerun it on the host (`tested --base 5861f6ca` here is recorded red from the container's 16 container-only failures, which are ticketed). I ask for the merge approval once the manager tells me the host run is green.
