# Report r390: 428-agent-replies-lose-their-last-filler-and-a-docker-worker-writes-its-done-report-once.md

- Task: 428-agent-replies-lose-their-last-filler-and-a-docker-worker-writes-its-done-report-once.md
- Written: 2026-12-28T23:45:33.339Z
- From session: token-saving-428

outcome: 428 done, uncommitted on task-428 (base f52371a2). Plugin 0.16.178, libs rebuilt.
commit: none yet (landing commits)
ran: typecheck, lint, check pass; affected tests 468 pass, 1 skipped; report-once-428.test.ts 25 pass; parity 2 fail on 3 stale .claude/scripts/lib mirrors until host pnpm refresh:runtime. full verification left to the landing.
findings: m066 notes already held (2 priors kept; mark-task-done close stated for host and Docker; host text unchanged). Guard diff check: skip.
next Docker task vs 424/426: compare average reply size (424 799 chars, 426 661) and main session context growth from the scribe's reply to the end (424 about 20 points, 2 of them a merge conflict; 426 about 32, including a fix round).
post-mortem: none (clean run)
ticket changes: none
