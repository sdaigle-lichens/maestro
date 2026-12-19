# 367 commit request

Task: 367-a-note-measures-what-epic-and-worker-files-cost-in-context-and-proposes-trims-cleanups-and-a-cheaper-refresh-hand-off.md
Epic: token-saving
Workflow: Documentation (@scribe), the only planned step, done. `done` has run.

## Changed

- New: `.claude/maestro-tasks/notes/367-context-cost-of-epic-and-worker-files.md` (10.6 KB). The measurement note: each file kind with its reader, when it is read, how often and its size, every figure marked measured or estimated, and its sources. Proposals P1 to P5 cover epic and worker files and R1 and R2 the refresh hand-off. The hand-off stays, per the 2026-12-06 decision. It ends with a question for the user.
- New: this request file.
- No code, nothing under `plugins/`, no version bump.

## Deviations from the ticket

- The token-saving EPIC.md measures 14,798 B, not the ~12.7 KB the ticket gave. The note uses the measured value.

## Verified

- Base commit 7630378909afa8b78bcaa48078fc523249979387. No code changed, so no type check or tests apply. The note was checked against the 4 acceptance criteria and all are met.
- Full verification left to the landing.

## Proposed commit message

```
docs(notes): measure context cost of epic and worker files, propose trims and a cheaper refresh hand-off (367)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

Files staged by path: the two notes above.
