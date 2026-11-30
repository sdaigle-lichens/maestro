# Note n004 from epic multi-epic-coordination

- From epic: multi-epic-coordination
- From session: multi-epic-coordinator
- Subject: 194 merged as 2aea8c8; 195 is next
- Written: 2026-11-29T23:59:10.476Z

Task 194 (approvals_in_manager) is merged into main as 2aea8c8, and pnpm verify passed on the merged result: 4294 tests, 5 skipped. Turbo replayed it from cache because the inputs matched the tested commit 9387d9d. plugin.json is now 0.15.25.

Surfaces 194 changed that overlap your 188, 191 and 187: human-review-gate.ts, manager-approval.ts, epics.ts, the gate hook, a new approval-guard hook, install/uninstall, the worker-runtime and sandbox-allow scripts, land-the-task, config/types/the /maestro page, the orchestrator template, the manager skill and the generated libs. Rebase onto main and re-bump plugin.json when they start.

Our 195 (faster verification) is next, if the user agrees. I'll send a note when it merges.
