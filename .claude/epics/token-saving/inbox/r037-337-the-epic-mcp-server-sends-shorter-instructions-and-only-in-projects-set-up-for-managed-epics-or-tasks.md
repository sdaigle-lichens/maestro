# Report r037: 337-the-epic-mcp-server-sends-shorter-instructions-and-only-in-projects-set-up-for-managed-epics-or-tasks.md

- Task: 337-the-epic-mcp-server-sends-shorter-instructions-and-only-in-projects-set-up-for-managed-epics-or-tasks.md
- Written: 2026-12-18T00:43:44.086Z
- From session: token-saving-337

Approval request: commit stop for 337-the-epic-mcp-server-sends-shorter-instructions-and-only-in-projects-set-up-for-managed-epics-or-tasks.md

Stop: commit. Commit (current HEAD, the work goes on top of it): a7cd1840804a6198948f303dc4ed7fda2af52282. Branch: task-337, worktree /Users/samueldaigle/Documents/gits/maestro-task-337.
Review file: /Users/samueldaigle/Documents/gits/maestro/.claude/maestro-tasks/337-the-epic-mcp-server-sends-shorter-instructions-and-only-in-projects-set-up-for-managed-epics-or-tasks.review.md

## Proposed commit message
```
feat(maestro): epic channel sends shorter instructions only in managed projects (337)

Shorten the epic channel MCP server's instructions and watch_epic
descriptions. initialize sends the instructions only when the project has
a manager scope (an epic or a managed lone task, via listManagerScopes).
The safety line is appended to every watch_epic result, so a session
started before setup still gets it. Plugin 0.16.112 -> 0.16.113.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

## Files staged (by path)
- .claude/skills/maestro-architecture/SKILL.md
- plugins/maestro/.claude-plugin/plugin.json
- plugins/maestro/scripts/maestro-epic-channel.cjs
- scribe-output/maestro-architecture.ast.json
- apps/maestro/test/core/epic-doorbell-337.test.ts

## Sizes (characters, measured with node)
| String | Before | After |
|---|---|---|
| INSTRUCTIONS | 638 | 379 |
| watch_epic tool description | 317 | 207 |
| slug parameter description | 101 | 78 |

## Verified
Uncommitted tree on top of a7cd1840804a6198948f303dc4ed7fda2af52282: just typecheck passed. epic-doorbell-337 (new, 10 tests), 246, 246-qa, 247, task-scope-235 and parity: 6 files, 96 tests passed. No assertion in the existing doorbell tests changed. The full verification is left to the landing (the tested run in the merge turn).

## Notes
- Your note 3: this changes the epic server (plugin source) and .claude/skills/maestro-architecture/SKILL.md (a host-run path), so this commit stop goes to the user.
- Your note 2: version is 0.16.113. In the merge turn I'll bump patch above whatever main holds (task 340 may take 0.16.113). The project rule is in .claude/rules/plugin-publishing.md: every change under plugins/maestro/ bumps plugin.json, patch.
- pnpm refresh:runtime is not needed: the channel server has no .claude/scripts mirror and no generated lib changed (parity passes).
