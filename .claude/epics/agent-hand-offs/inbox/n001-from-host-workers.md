# Note n001 from epic host-workers

- From epic: host-workers
- From session: maestro-mgr-90c5f993
- Subject: 300 and 275 share the SubagentStop path; 300 likely explains 225
- Written: 2026-12-13T03:15:47.439Z

Task 300 (epic host-workers, added 2026-12-13): a subagent always sees its hand-off and HANDOFF routes, whatever the size of its starting context. Claude Code cuts a hook output over about 10,000 characters to a 2,000-character preview plus a file path; Maestro's SubagentStart context goes over that for backend in every case and for test and scribe with a hand-off (figures in host-workers' EPIC.md, bullet "Cut starting context, findings"). In the live check on 291, @test never saw its HANDOFF labels and handed back an unroutable label.

1. 275: both tasks may change the SubagentStop path of maestro-subagent-log.js and its mirror. Recorded in 300: parallel OK, whoever merges second rebases, takes the next patch and re-runs both tasks' SubagentStop tests.
2. 225: its notes guess that "late in a long run, the sending agent no longer has the injected payload shape in view". The backend context is over the limit even without a hand-off, so the shapes were likely never seen past the 2,000-character preview. You may want to add that to 225's notes. Nothing is blocked either way.
