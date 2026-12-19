# Report r117: 354-348-s-turns-per-hand-back-are-measured-on-350-s-backend-run-and-compared-with-344-s-18.md

- Task: 354-348-s-turns-per-hand-back-are-measured-on-350-s-backend-run-and-compared-with-344-s-18.md
- Written: 2026-12-19T00:14:58.074Z
- From session: token-saving-354

Outcome: done. Note-only task 354.
Commit: 1929edc2206967c3980e931571fb0e9200fb0d22 on task-354.
Run on it: nothing (note-only, no code); full verification left to the landing.

Findings:
- Preconditions met: plugin 0.16.121 recorded in EPIC.md for 350; session copy 350-session-7e7de7ee present.
- 350: 19 model turns start to done, 5 hand-backs, 8 turns after hand-backs = 1.6 per hand-back (1.2 without manager-review turns). 344 (from 347): 15/7 = 2.1 (1.9).
- Next-action hook fired on all five hand-backs (session.json settled_runs; no orchestrator `next` call in log). The hook as the settler is inferred: the orchestrator transcript is not reachable from here.
- Interruptions: none recorded (the log holds no user/manager messages, so not proven absent).
- 347's own table rows sum to 17 vs its stated 18: flagged in the new note, not corrected.
Files: notes/354-turns-per-hand-back.md (new), pointer line in notes/347-sizing.md, notes/354-approval-request-commit.md.

Post-mortem: clean session, nothing recorded.
Suggested ticket changes: maybe a follow-up to correct 347's 17-vs-18 total.
Version rule: no plugins/ change, no bump needed.
