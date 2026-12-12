# Report r002: 294-a-host-worker-s-channel-files-and-session-folder-land-in-the-main-checkout-not-its-worktree.md

- Task: 294-a-host-worker-s-channel-files-and-session-folder-land-in-the-main-checkout-not-its-worktree.md
- Written: 2026-12-12T22:37:37.240Z

Done report for 294. Commit 5fee151c9fbc on `task-294`, rebased onto main 54e18dce, plugin 0.16.61. It replaces commit 7207e481 and plugin 0.16.59 named in r001. Full verification green on it (`pnpm verify`, recorded with `tested`).

Both defects were reproduced by failing tests in both start sequences, then fixed. A host worker's channel files are written, stamped, delivered and retired in the main checkout, and a session started in its worktree gets the `worktree` block at its first claim, so the write guard and the injected note act on it. Session state stays in the worktree.

The rebase conflicted only on the two version numbers (`plugin.json`, `runtimeVersion`), set to 0.16.61 by the epic's rule.

Still open: the live host check described in r001, now for an installed plugin 0.16.61 or later. The merge itself is approved by the user in this session and not yet run.
