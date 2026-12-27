# 363 commit request 4: the red-suite fix (merge turn, one fix attempt)

## Changed
The 363 event code moves out of core/herdr-client.ts into the new app-only core/herdr-events.ts. herdr-client.ts is byte-identical to cc747af7 again (the diff against it is empty). Nothing under plugins/ or .claude/scripts changes, and no version is bumped. Nothing in the plugin-entries import graph imports herdr-events.ts. Imports are updated in managers-live-updates.ts, managers-rail.ts and the four 363 test files, with no assertion changed. isolation.test.ts lists herdr-events.ts as a module that can start a process.

The skills are updated:
- managers-rail 1.6: a herdr-events.ts section, plus a Plugin graph rule under Things that bite.
- claude-session-bridge 2.19: herdr-events.ts added to the child_process list.

## Did
- @backend: wrote the fix.
- @reviewer, round 4: SUCCESS.
- @scribe: updated the skill docs.

## Deviations from the ticket
None.

Known trade-off, accepted by the reviewer: herdr-events.ts has its own copy, about 20 lines, of the code that finds the herdr binary. Sharing it would change the bundled herdr-client.ts. The skill says a change to how herdr is found must be made in both files.

Not done: @scribe could not run the code-graph extract for claude-session-bridge. It exited with code 15 because the AST file was written by code-graph 0.3.78, newer than the 0.3.75 running here. Rerun the extract once the plugin is updated.

## Verified
Run on the working tree on top of 6204a58a995b28b9b1bdb4a1525fe72582f43d90:
- `just typecheck`: ok
- test/core/parity.test.ts: 44 passed
- the 7 affected test files: 313 passed, 0 failed, 5 skipped
- ESLint and Prettier: clean

Full verification: `tested --base cc747af7` runs again right after this commit.

## Commit
Branch task-363. Stages exactly these files: apps/maestro/.claude/skills/claude-session-bridge/SKILL.md, apps/maestro/.claude/skills/managers-rail/SKILL.md, apps/maestro/src/core/herdr-client.ts, apps/maestro/src/core/herdr-events.ts, apps/maestro/src/core/managers-live-updates.ts, apps/maestro/src/main/managers-rail.ts, apps/maestro/test/core/herdr-events-363-gaps.test.ts, apps/maestro/test/core/herdr-events-363.test.ts, apps/maestro/test/core/managers-live-updates-363-gaps.test.ts, apps/maestro/test/core/managers-live-updates-363.test.ts, apps/maestro/test/isolation.test.ts.

Proposed message:
```
refactor(maestro): move herdr event code to app-only herdr-events.ts (363)

The plugin's maestro-epic.cjs bundle includes core/herdr-client.ts, so
363's event code there made the bundle stale (parity test 066). Move the
event subscription (HerdrEventSource, herdrEventsOver, nodeHerdrEvents,
parseHerdrEvent, parseSocketPath, HERDR_EVENTS_BUILT_AGAINST) into
core/herdr-events.ts, which nothing in plugin-entries imports.
herdr-client.ts is back to main's text; no plugin file or version changes.
Behaviour unchanged; tests change only their imports.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```
