# Review round 1 — task 246 (manager direction brief)

## Goal
Plugin ships an MCP channel server ("doorbell") that sends one channel event per new unacknowledged inbox entry of the manager's epic, ids and file path only.

## Deviations
- No "epic recorded for that session" lookup: the server cannot know the session id, so only the `watch_epic(slug)` tool call sets the epic.
- No installer allow rule written: whether the tool prompts in auto mode is unverified (the skill tells the manager to ask the user to allow `mcp__plugin_maestro_epic__watch_epic` once).
- Flag detection reads the parent `claude` command line via `ps` (Channel: ON/OFF/UNKNOWN) since initialize is identical either way; tested only through an override.
- Plugin version patch bump (0.16.18 -> 0.16.19), not minor.

## Decisions
- Reused announcement logic through new exports `newInboxViews` / `waitingInboxViews`; `watch` behaves as before.
- `watch` arming kept as the fallback until the retire task (247).
- Never declares permission-relay; events carry no report text.

## Touches
plugins/maestro: .mcp.json (new), scripts/maestro-epic-channel.cjs (new), skills/maestro-manager/SKILL.md, plugin.json. apps/maestro: core/epics.ts, core/plugin-entries/maestro-epic.ts, test/core/epic-doorbell-246.test.ts. Generated lib + mirror, .claude/maestro.json runtimeVersion.

## Sibling impact
245 (merged) shares maestro-manager SKILL.md; 247 (retire watch) will edit the same section and `epics.ts`.

## Questions
- Is the `ps`-based flag detection acceptable, or should the skill ask the user instead?
- Two flag entries (maestro + design-studio) remain unverified: leave to 247 or the user?

## Proposed commit (commit stop)

Commit on task-246 with this message, the task's own files only (code, tests, plugin files, generated lib and mirror, .claude/maestro.json runtimeVersion, the five developer skills and their scribe-output ast files):

```
feat(plugin): epic doorbell channel wakes the manager on new inbox entries

Ship a stdio MCP channel server (epic, watch_epic) in the maestro plugin that
announces each new unacknowledged report, note or review request of an epic
as one channel event (ids and file path only), detects a missing channel flag
and keeps the watch fallback. Reuses the inbox logic through newInboxViews and
waitingInboxViews. Plugin 0.16.19. Task 246.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>
```

## Verified

Worktree HEAD 35d98f3 plus the uncommitted task changes: full suite green (292 files, 5865 passed, 0 failed), lint, check, typecheck and parity green; reviewer passed on re-review.

## Merge plan (merge stop)

Merge task-246 (tip 2337514) into main with --no-ff on the host, run by the manager or the user:

```
CLAUDE_PROJECT_DIR='/Users/samueldaigle/Documents/gits/maestro' node '/Users/samueldaigle/Documents/gits/maestro/.claude/scripts/maestro-task-status.cjs' merge '246-a-worker-s-report-wakes-the-epic-manager-within-seconds-through-a-doorbell-channel.md'
```

Merge order: after 245 (merged); 247 waits for this. Whoever merges re-bumps plugins/maestro plugin.json if 0.16.19 is taken. Then VERIFY runs on the merged result.
