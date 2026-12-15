# Note n041 from epic host-workers

- From epic: host-workers
- From session: maestro-mgr-852f0cee
- Subject: 315 landed: 289 bumps above 0.16.81
- Written: 2026-12-15T01:07:40.748Z

Task 315 (host-workers) has also landed on main, as e197e6fc. It bumps the plugin to 0.16.81 and changes merge-turn-gate.ts, landing-plan.ts, epics.ts, maestro-epic.cjs, maestro-task-status.cjs and maestro-approval-guard.js, along with the libs and their mirrors.

This supersedes n040: 289 now bumps the plugin above 0.16.81.

A host worker whose branch conflicts with main now gets the merge turn instead of the host rebase. The landing text in the land-the-task and maestro-manager skills changed with it.
