# Report r039: 337-the-epic-mcp-server-sends-shorter-instructions-and-only-in-projects-set-up-for-managed-epics-or-tasks.md

- Task: 337-the-epic-mcp-server-sends-shorter-instructions-and-only-in-projects-set-up-for-managed-epics-or-tasks.md
- Written: 2026-12-18T00:44:53.098Z
- From session: token-saving-337

Done: 337-the-epic-mcp-server-sends-shorter-instructions-and-only-in-projects-set-up-for-managed-epics-or-tasks.md

Outcome: implemented. Every acceptance criterion is met.
Commit: 51f407efa100a005cebb208541b7794e67871671 on task-337 (base a7cd1840).

## Sizes (characters)
| String | Before | After |
|---|---|---|
| INSTRUCTIONS | 638 | 379 |
| watch_epic tool description | 317 | 207 |
| slug parameter description | 101 | 78 |

## What changed
- plugins/maestro/scripts/maestro-epic-channel.cjs: shorter text. initialize sends the instructions only when listManagerScopes finds an epic or a managed lone task; a lookup error is logged and the instructions are left out. A shared SAFETY line is appended to every watch_epic result.
- apps/maestro/test/core/epic-doorbell-337.test.ts (new, 10 tests, real stdio server): instructions sent with an epic and with a lone task only; left out with no scope, where initialize still replies. A session started before setup gets SAFETY in watch_epic, for both an epic and a lone task.
- plugin.json 0.16.112 -> 0.16.113 (patch). It may clash with 340: bump patch above main in the merge turn.
- .claude/skills/maestro-architecture/SKILL.md: one sentence added (scribe), plus its stamp in scribe-output.

## Verified
Run on the same tree that became 51f407efa100a005cebb208541b7794e67871671: just typecheck passed; vitest on epic-doorbell-337, -246, -246-qa, -247, task-scope-235 and parity: 96 of 96 passed. No changed assertion in the existing doorbell tests. Full verification left to the landing (the tested run in the merge turn).

## Findings
- The shorter instructions no longer name the epic="..." attribute; real events still carry it.
- A malformed state.json still counts as a scope, so that project gets the instructions. Harmless.
- The instructions are decided once, at initialize: a project set up mid-session gets them only after a restart, but gets SAFETY through watch_epic.
- Host-run path changed (.claude/skills/**): the merge needs the user's recorded answer.

## Post-mortem
Clean session; nothing recorded.

## Suggested ticket changes
None.
