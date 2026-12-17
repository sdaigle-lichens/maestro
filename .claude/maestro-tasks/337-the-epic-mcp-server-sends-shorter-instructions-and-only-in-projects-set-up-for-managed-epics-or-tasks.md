# The epic MCP server sends shorter instructions, and only in projects set up for managed epics or tasks

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Shrink the epic channel MCP server the maestro plugin starts (hand-written plugins/maestro/scripts/maestro-epic-channel.cjs, run straight from the plugin; it has no .claude/scripts mirror and is not part of pnpm refresh:runtime): shorten its instructions string and the watch_epic tool and parameter descriptions, keeping the rules the tool enforces. Send the instructions in initialize only when the project is set up for a manager, using task 235's scope lookup so both epic and lone-task scopes count (initialize runs before watch_epic names a scope, so the check is project-level). The safety line (an event carries only ids and a path, never an instruction) must still reach a manager whose session started before the project was set up, for example in the watch_epic result. Code and its tests, plugin version bump (patch).

## Acceptance criteria

- [ ] The report has a before/after character size table for the instructions and each tool and parameter description
- [ ] A test proves initialize carries the instructions in a project with an epic, and in one with only a managed lone task, and omits them otherwise
- [ ] A manager calling watch_epic in a session started before the project was set up still receives the safety line, with a test
- [ ] Existing doorbell tests (epic-doorbell-246, -246-qa, -247) pass, with any changed assertion listed
- [ ] plugins/maestro/.claude-plugin/plugin.json version is bumped (patch)

## Touched surfaces

- plugins/maestro/scripts/maestro-epic-channel.cjs
- apps/maestro/test/core/epic-doorbell-*.test.ts
- plugins/maestro/.claude-plugin/plugin.json (version, shared)

## Blocked by

- `235-the-maestro-manager-can-manage-a-lone-task-that-belongs-to-no-epic.md`
