# Epic: token-saving

## Goal

Cut the context the maestro plugin loads into Claude sessions (skills, agents, hooks, MCP, needless steps) without losing clarity or edge-case handling

## Scope

In: skill descriptions and bodies (278, 332, 333, 334), agents (335), hook output (336), the epic MCP server (337), and removing or scripting needless steps (338, last).
Out: project rules. The plugin ships none of its own; the user dropped this item.

## Decisions

- Quality bar: every task reports each instruction it removes, with where that instruction still lives or why it is safe to drop. No edge case or branch is lost. A test that pins wording changes only when the rule it guards survives.
- The orchestrator's description re-syncs into existing projects when the project hasn't edited it (user's choice at plan review, F1). 278 owns that description alone.
- 278 was reused and narrowed in place. Its original MCP and agent criteria moved to 337 and 335.
- 338 leads with the worker-to-manager relay: hops a hook or script could carry so neither session spends a turn on transport (user's request, added after the tasks were written).
- Shared files: plugin.json version (the later merge re-bumps) and the generated libs and mirrors (the later merge rebases and reruns pnpm refresh:runtime, never hand-merges).
