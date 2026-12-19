# 354 — commit approval request

Task: 354-348-s-turns-per-hand-back-are-measured-on-350-s-backend-run-and-compared-with-344-s-18.md
Branch: task-354, HEAD before commit 38c33a1fac4b5ff6a055fc70d95460da47306e00

## Changed
- .claude/maestro-tasks/notes/354-turns-per-hand-back.md (new note)
- .claude/maestro-tasks/notes/347-sizing.md (one pointer line)
- this request file

## Did
- @scribe: measured 350's run from the session copy with 347's method: 1.6 turns per hand-back (8/5) against 344's 2.1 (15/7); 1.2 vs 1.9 without manager-review turns. Hook fired on all five hand-backs (session.json settled_runs, no orchestrator `next` call); transcript not reachable, so that is inferred. Both preconditions met (plugin 0.16.121 in EPIC.md; session copy present). Interruptions: none recorded.

## Deviations from the ticket
- None. Flags 347's own table summing to 17 vs its stated 18, without correcting it.

## Verified
- Note-only change; no code, nothing to test. Full verification left to the landing.

## Proposed commit message
docs(notes): measure 350's turns per hand-back against 344's (task 354)
