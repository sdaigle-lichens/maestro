# Report r021: 249-a-maestro-setting-starts-managers-with-the-doorbell-channel-and-warns-when-the-org-blocks-channels.md

- Task: 249-a-maestro-setting-starts-managers-with-the-doorbell-channel-and-warns-when-the-org-blocks-channels.md
- Written: 2026-12-06T22:31:36.803Z
- From session: manager-worker-messaging-249

Done report, task 249. Commit ef116d865ab7d350ae5397f3def26b63cf0ef01e on task-249 (base 2384144; the rebase was skipped in the container, the host merge integrates the bookkeeping-only commits since).

Outcome: manager_channels setting, channel flag on Maestro's own manager launch, channel-blocked command, /maestro card, plugin 0.16.25.
Verified: just verify in the worktree on this commit, exit 0: lint, typecheck, check and tests green (305 files, 6003 passed, 14 expected fail, 6 skipped); parity.test.ts passes after the host's refresh:runtime. Working tree clean.
Findings: (a) the app cannot read the org channelsEnabled policy, so the page warns from a manager-reported record (static inspection, no live-login probe); (b) the start dialog cannot be skipped, so an auto-opened manager waits at it. Both in EPIC.md. Reviewer warning (blocked record root) fixed per the manager's direction.
Post-mortem notes: one loop-back (test found the manual command built in the renderer; backend fixed it); a frontend step ended with a wrong HANDOFF label and was corrected.
Suggested ticket changes: none.
