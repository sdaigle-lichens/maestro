# Report r063: 443-every-live-session-shows-its-log-in-its-chat-view-other-live-sessions-get-a-sidebar-section-and-the-session-log-page-is-gone.md

- Task: 443-every-live-session-shows-its-log-in-its-chat-view-other-live-sessions-get-a-sidebar-section-and-the-session-log-page-is-gone.md
- Written: 2026-12-30T16:17:11.320Z
- From session: manager-sidebar-443

Outcome: done
Task: 443-every-live-session-shows-its-log-in-its-chat-view-other-live-sessions-get-a-sidebar-section-and-the-session-log-page-is-gone.md
Commit: bcfdda1bf4b1c6985d74ec4690a50ad2b95b7060 on task-443 (parent 51f4d1ff), 104 files, commit approval r062 recorded.
Verified: `just affected-tests` on tree 852bcd43 (code identical to the commit; only markdown skills changed after it): 11667 passed, 0 failed, 21 skipped. Typecheck, lint and check green (reviewer round 5). Full verification left to the landing (the merge turn's `tested` run).
Path: @backend, @frontend, manager review on-track (m017), cold review (3 rounds: one FAIL on links followed in SessionEnd writes, fixed), @test (4 rounds: one backend defect on run_id after a final end, fixed), @reviewer (one FAIL on missing AC4/AC9 tests, added), @scribe (skills; comments and plugin docs went through backend).
Acceptance criteria: all met in code and tests, per the reviewer. Plugin 0.16.187 (main 0.16.186), libs regenerated, parity green after the host `pnpm --dir /Users/samuel-d/Documents/gits/maestro-task-443 refresh:runtime`.

Hand checks for the user:
- Switch between Chat and Log for the manager and for a Docker worker.
- A session started outside any epic shows under "Other sessions" and goes when closed.
- The log in wide and narrow windows.

Merge notes: the commit changes host-run files (.claude/scripts/**, .claude/skills/**, .claude/maestro.json, .claude/agent-forks.json), so the merge needs the user's recorded answer (host-run-change).

Open doubts and suggested follow-up tickets:
- The ended check in maestro-task-status.cjs vs core isSessionEnded has no test (the script has no export).
- readFileNoFollow has no size cap on session.json in the final SessionEnd.
- The round 3/4 tests had no negative control run on the old code.
- routeTree.gen.ts was edited by hand.
- contracts.ts (~3,130 lines) grew without a split (shared types only).
- An open Log tab on an ended other session shows until the entry leaves the list (~7 s), as the manager accepted.

Post-mortem: p024 to p031 recorded (p031 corrects p024: manager_approval was recorded; the 'not recorded' read came from the corrupted session.json, p025).
