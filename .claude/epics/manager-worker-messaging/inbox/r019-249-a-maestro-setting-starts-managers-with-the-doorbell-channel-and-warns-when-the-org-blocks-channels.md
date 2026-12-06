# Report r019: 249-a-maestro-setting-starts-managers-with-the-doorbell-channel-and-warns-when-the-org-blocks-channels.md

- Task: 249-a-maestro-setting-starts-managers-with-the-doorbell-channel-and-warns-when-the-org-blocks-channels.md
- Written: 2026-12-06T22:25:25.787Z
- From session: manager-worker-messaging-249

Approval request: commit stop for task 249 (249-a-maestro-setting-starts-managers-with-the-doorbell-channel-and-warns-when-the-org-blocks-channels.md), commit base 2384144 (HEAD of task-249, work uncommitted), review file .claude/maestro-tasks/249-a-maestro-setting-starts-managers-with-the-doorbell-channel-and-warns-when-the-org-blocks-channels.review.md.

Proposed commit message:
feat(manager): manager_channels setting adds the doorbell channel flag, blocked-channels report and /maestro card (task 249)

Files: the manager_channels core slice (manager-channels.ts new, config, types, contracts, epics, plugin-entries, ipc, preload), the /maestro page card, the channel-blocked command, maestro-manager SKILL.md, generated libs and .claude/scripts mirrors (refreshed by the host), plugin.json 0.16.25, .gitignore, EPIC.md check answers (a) and (b), four concept skills plus scribe-output AST files, and 5 new test files.

Verified (uncommitted tree on base 2384144): full maestro suite 313 files, 6024 passed, 0 failed (14 expected-fail, 6 skipped); parity.test.ts 44 passed after host refresh:runtime; just lint and just typecheck exit 0. Reviewer PASS.
Non-blocking reviewer warning, not fixed: channelsViewFor reads the blocked record from currentRoot while channel-blocked writes mainCheckoutRoot, so from a non-main worktree the page can miss the warning.
Findings: check (a) the app cannot read the org channelsEnabled policy (settled by static inspection, not a live login probe); check (b) the start dialog cannot be skipped. Rebase skipped (container); version 0.16.25 as the manager instructed.
