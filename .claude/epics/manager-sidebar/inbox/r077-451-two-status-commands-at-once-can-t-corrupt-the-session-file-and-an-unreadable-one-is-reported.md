# Report r077: 451-two-status-commands-at-once-can-t-corrupt-the-session-file-and-an-unreadable-one-is-reported.md

- Task: 451-two-status-commands-at-once-can-t-corrupt-the-session-file-and-an-unreadable-one-is-reported.md
- Written: 2026-12-30T23:14:25.813Z
- From session: manager-sidebar-451

Outcome: done
Task: 451-two-status-commands-at-once-can-t-corrupt-the-session-file-and-an-unreadable-one-is-reported.md
Commit: 37b6fcfb409b24d42644c1eefefcf9433a252e56 on task-451 (base 2bf0762410d2b2fa0bb5928f985e654b34b51325). 62 files.
Verified on the committed tree: `just affected-tests` 385 files, 9080 passed, 0 failed, 18 skipped, no SANDBOX SKIPS; parity.test.ts 44/44 after host `pnpm --dir <WT> refresh:runtime` (q008); `just typecheck`, `just lint`, `just check` passed (reviewer). full verification left to the landing.
Workflow: @backend; manager review m020 on-track; @reviewer--cold-review (3 rounds, passed round 7); @test (passed); @reviewer (FAIL coverage round 1, passed round 7); @scribe. Commit approval: user answer recorded (r075).
Built: core session-state.ts (one session.json update helper: unique temp, lock dir next to file, re-read inside lock); dir-lock.ts (shared with epics.ts withLock; only a dead holder's lock broken; live holder kept however long; 5 s bounded wait); unparseable session.json: stop/next/plan/plan-show/plan-step/handoff-issues/done/set-session-workflow (+release, tested no-arg) exit 1 naming the file, write nothing; hooks fail open, never overwrite; swept folders not recreated: .swept/<id> mark in every checkout the sweep deletes from, fail closed on planted entries, re-check after mkdir; lock excluded from bindSessionToWorktree copy; handoff-issues removes only printed issues. Plugin 0.16.189; libs + mirrors rebuilt; session-state.md, epics.md, guarded-files.txt updated.
No fixed temp name in any session.json writer: tests session-state-451*.test.ts, session-swept-mark-451.test.ts.
Out of scope per m020 Q3, fixed/pid-only temp names left in non-session writers: maestro-workflow-spec.cjs and maestro-team-meeting.cjs (maestro.json writers) and six core files with pid-only temp names; full list in /Users/samuel-d/Documents/gits/maestro/.claude/channels/task-451/test/backend.1.md.
Findings / follow-ups: (1) sweep reads main_root from session-writable session.json to pick where to delete and mark (delete pre-existing); (2) task-status plan in a worktree after a sweep exits 1 with raw ENOENT naming main's path (writes nothing); (3) the "session.json.lock is a symlink" refusal seen once live under concurrency was never reproduced: fix is a guess; (4) most new tests pass on base too (regression guards, not fail-first); (5) lock limits: macOS pid reuse keeps a dead lock; holder in another container unjudged until 10 min (epic lock was 15 s); a copy >5 s makes a waiting hook drop its write (fail open); older plugin copies still break the epic lock by age. (6) Merge risk with 447: epics.ts lock moved, generated libs; whichever lands second merges and rebuilds.
Note: commit printed "Unable to create .git/packed-refs.lock: Read-only file system"; the commit and branch ref are fine (task-451 = 37b6fcfb).
Post-mortem: p036, p037, p038, p039, p040.
Suggested ticket changes: none.
