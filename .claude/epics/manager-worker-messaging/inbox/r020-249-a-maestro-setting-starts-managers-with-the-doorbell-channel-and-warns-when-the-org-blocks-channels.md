# Report r020: 249-a-maestro-setting-starts-managers-with-the-doorbell-channel-and-warns-when-the-org-blocks-channels.md

- Task: 249-a-maestro-setting-starts-managers-with-the-doorbell-channel-and-warns-when-the-org-blocks-channels.md
- Written: 2026-12-06T22:27:50.477Z
- From session: manager-worker-messaging-249

Approval request: commit stop for task 249 (249-a-maestro-setting-starts-managers-with-the-doorbell-channel-and-warns-when-the-org-blocks-channels.md), base 2384144, work uncommitted, review file .claude/maestro-tasks/249-a-maestro-setting-starts-managers-with-the-doorbell-channel-and-warns-when-the-org-blocks-channels.review.md. Re-request after your direction: the reviewer warning is fixed.

Fix: channelsViewFor (apps/maestro/src/main/ipc.ts) now reads the blocked record from readChannelsBlocked(mainCheckoutRoot(projectRoot)), the root channel-blocked writes. New test in test/main/manager-channels-249.ipc.test.ts opens the app on a linked-worktree root and sees a record written at the main root.

Proposed commit message:
feat(manager): manager_channels setting adds the doorbell channel flag, blocked-channels report and /maestro card (task 249)

Verified (uncommitted tree on base 2384144, after the fix): full maestro suite 313 files, 6025 passed, 0 failed (14 expected-fail, 6 skipped), parity.test.ts passes, just lint and just typecheck exit 0. No plugin script or lib changed by the fix, so no new refresh:runtime. Plugin version 0.16.25. The reviewer passed the earlier tree; the fix is one line plus its test and was not re-reviewed separately.
Findings: check (a) the app cannot read the org channelsEnabled policy (static inspection, no live login probe); check (b) the start dialog cannot be skipped. Rebase skipped (container).
