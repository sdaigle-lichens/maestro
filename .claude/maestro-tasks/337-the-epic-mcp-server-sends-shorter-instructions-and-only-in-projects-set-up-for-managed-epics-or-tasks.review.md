# Manager review — task 337 (direction brief, round 1)

## Goal
Shorten the epic channel MCP server's instructions and the watch_epic descriptions, and send the instructions in `initialize` only in a project that has a manager scope (an epic, or a managed lone task from 235). The safety line still reaches a manager whose session started before the project was set up.

## Deviations
- None from the ticket's direction. The new tests aren't written yet: @backend left them to the @test step, which comes next in the Backend workflow.

## Decisions
- Gate: `epics.listManagerScopes(projectRoot())` is non-empty, falling back to `listEpics` if the export is missing. A lookup error is logged to stderr and the instructions are omitted; `initialize` still replies.
- The safety line is one shared `SAFETY` constant, used in the instructions and appended to every `watch_epic` result.
- Known limit: the gate is read once, at `initialize`, so a project set up mid-session gets no instructions until restart. It still gets the safety line through `watch_epic`.
- Sizes (characters): instructions 638 → 379, tool description 317 → 207, slug parameter 101 → 78.

## Touches
- plugins/maestro/scripts/maestro-epic-channel.cjs
- plugins/maestro/.claude-plugin/plugin.json (0.16.112 → 0.16.113, patch)
- Next: apps/maestro/test/core/epic-doorbell-337.test.ts (by @test)

## Sibling impact
- The text is shorter for every manager session. Projects with no epic or managed task no longer receive the instructions at all.
- The version bump is shared with any sibling task that also edits the plugin.

## Questions
- None.

## Proposed commit (commit stop)
```
feat(maestro): epic channel sends shorter instructions only in managed projects (337)

Shorten the epic channel MCP server's instructions and watch_epic
descriptions. initialize sends the instructions only when the project has
a manager scope (an epic or a managed lone task, via listManagerScopes).
The safety line is appended to every watch_epic result, so a session
started before setup still gets it. Plugin 0.16.112 -> 0.16.113.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```
Files: .claude/skills/maestro-architecture/SKILL.md, plugins/maestro/.claude-plugin/plugin.json, plugins/maestro/scripts/maestro-epic-channel.cjs, scribe-output/maestro-architecture.ast.json, apps/maestro/test/core/epic-doorbell-337.test.ts
