# A note measures what epic and worker files cost in context and proposes trims, cleanups and a cheaper refresh hand-off

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

A measurement note only, no code change and no version bump. Files written during an epic and read back later (EPIC.md, post-mortem.json, task files and their review briefs, channel messages, notes/, the epic inbox) grow over an epic: token-saving's EPIC.md is about 12.7 KB and its post-mortem.json about 34 KB. For each file kind, find who reads it into a model's context (manager, orchestrator, subagent), when, how often and at what size. Sources the worker can use: the runtime code that reads each file, file sizes, the kept session copy under .claude/maestro-tasks/notes/350-session-7e7de7ee/, the epic inbox, state.json and post-mortem.json. Session logs are wiped at SessionEnd and Claude Code transcripts are out of reach, so figures estimated from code are allowed; mark each figure measured or estimated. Propose trims, leaner formats or cleanup points (for example moving finished tasks' decisions out of EPIC.md, or a cleanup at the epic end boundary), each with its estimated saving and risk. Also propose ways to make the host refresh:runtime hand-off a Docker worker needs cheaper (post-mortem p001, p005, p006, p011, p014, p015, p028, p033, p041), for example one refresh per merge chain or a clearer request text. The hand-off itself stays (EPIC.md decision of 2026-12-06: the container keeps .claude/scripts read-only): propose nothing that removes it or makes those scripts writable. End with a question for the user, who picks the fixes.

## Acceptance criteria

- [ ] A note under .claude/maestro-tasks/notes/ lists each file kind with reader, frequency and size, each figure marked measured or estimated, and names its sources.
- [ ] At least three proposals for epic and worker files, each with estimated saving and risk.
- [ ] At least one proposal that makes the refresh hand-off cheaper, stating that the hand-off stays per the epic decision.
- [ ] The note ends with a question for the user.

## Touched surfaces

- .claude/maestro-tasks/notes/ (new note) only; no version bump

## Blocked by

None — can start immediately
