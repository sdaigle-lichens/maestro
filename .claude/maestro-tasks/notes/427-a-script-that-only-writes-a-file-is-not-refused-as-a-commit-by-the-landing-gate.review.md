# Manager review, round 1: task 427

## Goal
In Code Mode, a script that only saves a file (tools.Write or tools.Edit) whose text holds a git commit or merge no longer reports a landing stop. The fix reuses confinedReplRefusal: a script it admits reports no landing stop, and any other script is judged as today.

## Deviations
- The builder added one line to plugin-entries/maestro-epic.ts (an export, presumably confinedReplRefusal or something it needs), so the rebuilt plugins/maestro/scripts/lib/maestro-epic.cjs grew by about 574 lines. The task did not name this file. Every other export is kept.
- No new tests yet. @test writes them, as the workflow says.
- Docs (guard-design notes, hooks.md) are left to @scribe.

## Decisions
- No new parser and no exemption by path. The strict check's allow-list is unchanged; a comment in repl-code.ts says it now also decides when the landing gate stays quiet.
- When the gate refuses a script, the message adds the tools.Write / tools.Edit / test-file line. The refusal of a shell command is unchanged.
- Plugin version bumped to 0.16.178 (patch).

## Touches
apps/maestro/src/core/approval-guard.ts, apps/maestro/src/core/repl-code.ts (comment), apps/maestro/src/core/plugin-entries/maestro-epic.ts, plugins/maestro/scripts/maestro-approval-guard.js, plugins/maestro/scripts/lib/maestro-epic.cjs (generated), plugins/maestro/.claude-plugin/plugin.json.

## Sibling impact
424 runs in parallel and touches nothing under plugins/. The .claude/scripts mirrors are now stale: parity.test.ts fails 2 until `pnpm refresh:runtime` runs on the host (the landing step).

## Questions
- Is the larger maestro-epic.cjs bundle (a new export pulled into the epic entry) an acceptable direction, or should the check be reached another way?
