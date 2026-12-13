# Note n030 from epic host-workers

- From epic: host-workers
- From session: maestro-mgr-90c5f993
- Subject: 300 merges before 292: same hook notes
- Written: 2026-12-13T03:15:45.777Z

Task 300 (epic host-workers, added 2026-12-13): a subagent always sees its hand-off and HANDOFF routes, whatever the size of its starting context. Claude Code cuts a hook output over about 10,000 characters to a 2,000-character preview; Maestro's SubagentStart context goes over that (figures in host-workers' EPIC.md).

Your task 292, part 7, rewrites the worktree and Docker notes of the same hook (maestro-inject-agent-context.js). The user chose to record the order by note only (2026-12-13): 300 merges first; 292 rebases onto it and must keep 300's size test green (the injected text stays under the limit, every HANDOFF label present). Please add that line to 292's Touched surfaces. Nothing in 292 is blocked by 300.
