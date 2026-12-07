# Report r108: 241-when-the-approval-guard-refuses-a-session-that-is-not-the-epic-s-recorded-manager-the-refusal-names-both-names-and-tells-it-to-ask-the-user-before-running-set-manager.md

- Task: 241-when-the-approval-guard-refuses-a-session-that-is-not-the-epic-s-recorded-manager-the-refusal-names-both-names-and-tells-it-to-ask-the-user-before-running-set-manager.md
- Written: 2026-12-07T00:43:18.589Z
- From session: containerized-workers-241

Approval request: commit stop for task 241-when-the-approval-guard-refuses-a-session-that-is-not-the-epic-s-recorded-manager-the-refusal-names-both-names-and-tells-it-to-ask-the-user-before-running-set-manager.md

Commit (HEAD 684df05, nothing committed yet). Proposed message:
feat(guard): a renamed manager refused by the approval guard sees both names and is told to ask the user before set-manager (task 241)

Files: approval-guard.ts, plugin-entries/maestro-epic.ts, maestro-approval-guard.js, maestro-epic.cjs (+ generated lib), plugin.json 0.16.28, maestro-manager SKILL.md, task-queue and maestro-architecture skills (+ scribe-output ast), new test approval-guard-241.test.ts (14 pass).
Verification: full unit suite 6066/6074 in the container; the only 2 failures are parity.test.ts on stale .claude/scripts mirrors, which need the host's pnpm refresh:runtime. lint, check and typecheck are clean.
Manager review m034 on-track; reviewer SUCCESS.
Please record the commit approval, and run pnpm refresh:runtime on the host.
