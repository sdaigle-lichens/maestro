# Report r155: 367-a-note-measures-what-epic-and-worker-files-cost-in-context-and-proposes-trims-cleanups-and-a-cheaper-refresh-hand-off.md

- Task: 367-a-note-measures-what-epic-and-worker-files-cost-in-context-and-proposes-trims-cleanups-and-a-cheaper-refresh-hand-off.md
- Written: 2026-12-19T14:41:36.433Z
- From session: token-saving-367

Outcome: done. Wrote the measurement note .claude/maestro-tasks/notes/367-context-cost-of-epic-and-worker-files.md. All 4 acceptance criteria are met: each file kind with its reader, frequency and size, every figure marked measured or estimated, sources named; proposals P1 to P5 for epic and worker files, each with saving and risk; R1 (one refresh per merge chain) and R2 (a shorter request text) for the refresh hand-off, which stays per the 2026-12-06 decision; it ends with a question for the user.
Commit: 47ea808f0602d1b10a3aedae6d08725d4343186d on task-367 (docs only: the note plus notes/367-commit-request.md).
Run on it: nothing. Docs-only, no code, nothing under plugins/, no version bump; the note was checked against the acceptance criteria.
Full verification left to the landing.
Findings: the token-saving EPIC.md measures 14,798 B, not the ~12.7 KB the ticket gave; the note uses the measured value. Session logs are wiped, so read frequencies are estimated from code.
Post-mortem: clean session, nothing recorded.
Suggested ticket changes: none. The user picks which of P1 to P5, R1 and R2 to queue (the note's closing question).
