# Report r013: 248-the-manager-closes-a-finished-worker-itself-instead-of-failing-in-the-sandbox.md

- Task: 248-the-manager-closes-a-finished-worker-itself-instead-of-failing-in-the-sandbox.md
- Written: 2026-12-06T21:19:03.674Z
- From session: manager-worker-messaging-248

Done: 248-the-manager-closes-a-finished-worker-itself-instead-of-failing-in-the-sandbox.md

Commit: 66beee02d7cd64890475b03a8527c79adf7519ea (task-248, on top of main 9150c65; feature commit 61f7f24, version bump 66beee0). Plugin version 0.16.23, .claude/maestro.json runtimeVersion 0.16.23.

Verified on 66beee02d7cd64890475b03a8527c79adf7519ea: fresh run of the full maestro suite, 304 files, 5930 passed, 14 expected fail, 6 skipped, 0 failed. just verify exit 0 (its turbo replay was cached, so the fresh vitest run is the evidence). Parity test 44/44. Lint, check, typecheck exit 0 on the earlier tree.

Outcome: both installers add the project's workers cache folder to sandbox.filesystem.allowWrite (settings.local.json), list it in permissionsAdded, and both uninstallers remove it (manager direction m003 carried out). merge prints the exact '! git -C ... worktree remove ...' command when the sandbox blocks the removal (merge and mark-merged are the steps that remove the worktree; .git/worktrees stays read-only, not opened). The manager skill hands one '!' command (finish-worker per worker, worktree remove, prune) on a sandbox error and no longer forbids prune. Published install/update docs and the installing-maestro concept skill updated.

Findings / post-mortem: backend twice ended without HANDOFF/payload; a stale 'Never run it yourself' prune line cost a loop-back; direction arrived after the first pass so test, review and docs ran twice; the rebase onto 9150c65 hit a read-only .git in the container and the user ran it on the host. Not tested live: a real sandboxed manager running finish-worker, prune and the worktree removal after an install.

Suggested ticket change: published docs write the cache folder as ~/.cache/maestro/workers/<project>, the code names it <project>-<hash8>; a small wording fix.
