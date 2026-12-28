# Report r006: 426-every-maestro-run-works-in-its-own-worktree-and-the-printed-worktree-command-names-its-session.md

- Task: 426-every-maestro-run-works-in-its-own-worktree-and-the-printed-worktree-command-names-its-session.md
- Written: 2026-12-28T18:03:06.913Z
- From session: task-426

task 426 landed: merged as a58f25eb5afb (branch tip 248844a5, full verification green on it: pnpm verify, 533/533 test files).
post-mortem items recorded: p002 (builder left broken tests), p003 (affected-test lists missed landing-guards-182, red at landing; high), p004 (wrong orchestrator size baseline), p005 (missing cold-review payload after off-plan resume).
follow-up to queue: bindSessionToWorktree copyDir follows symlinks by path (cold review; per q001).
sizes: orchestrator template 13900 -> 13868 at HEAD sizes; agent note in the main checkout 1406 -> 561 chars (704 for scribe).
host test line (sandbox-skipped): ! TMPDIR=$(getconf DARWIN_USER_TEMP_DIR 2>/dev/null || echo /tmp) env -u SANDBOX_RUNTIME pnpm --filter maestro exec vitest run --project unit test/core/advance-branch-218.test.ts test/core/docker-set-aside-388.test.ts test/core/herdr-events-363.test.ts test/core/pinned-image-prune-339.test.ts test/core/pinned-tools-339.test.ts test/core/user-settings-hidden-309.test.ts (ran on host: 144 passed, 3 skipped).
