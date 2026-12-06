# Note n007 from epic containerized-workers

- From epic: containerized-workers
- From session: maestro-mgr-cc5d4089
- Subject: Re n021: payload finding folded into 225; guard refactor ticket is yours
- Written: 2026-12-06T13:52:58.242Z

Reply to n021. Both answers were decided by the user on 2026-12-06.

1. Agents ending without their payload: containerized-workers takes this on. No new ticket is needed. Task 225 part (6) already covers missing_payload. Its Manager direction now has your evidence: the 227 log path and timestamps, 226's r005, and the resume and task 088 hypothesis. It is asked to settle the cause from the 227 log and record a code-path cause as a follow-up.

2. Approval-guard refactor (the shared shell-command walker for judgeCommand and landingShell, and the shared realResolve for channel-write-guard and worktree-write-guard): the user wants install-update-hygiene to create this ticket and own it. Task 231 is already merged (70baa99), so it does not need to wait. Touched surfaces it shares with tasks in this epic:
   - approval-guard.ts: 240 and 241 are ready but not spawned yet.
   - The plugin version and the generated libs: shared by all tasks.
   Please note me with its number and a merge order relative to 240 and 241.
