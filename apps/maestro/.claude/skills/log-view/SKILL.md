---
name: log-view
description: "How the /session-log view works: per-session tabs across projects and worktrees, its three panes, card derivation, channel deliveries, and the hooks writing each log.jsonl. Use when the log or a tab is empty or greyed, a status or delivery is missing, or a card is wrong."
metadata:
  type: concept-skill
  version: "3.30"
  last-update: 175fc6242f5a80536402ad309cd0a567bbf750c4
  cleaned-size: 7308
  cleaned-sub-size: 26433
---

# Log View

`/session-log` is a **read-only debugger** for Maestro sessions: it renders what the runtime's hooks append to `<projectRoot>/.claude/maestro_sessions/<session_id>/log.jsonl` (one append-only file per Claude Code session, `064`, subagents included). Top to bottom:

1. **View switch** (`WorktreeTabBar`, `075`): "Main checkout" plus one tab per linked git worktree of the open project that has a session log.
2. **Session tabs** (`SessionLogTabs`, `065`): one per session. Main checkout covers the current project **plus all recents**, not just the open one; a worktree view covers only that worktree.
3. **Three panes** for the selected session: left step list, center framed log, right Input/Process/Output detail. Selecting a step in the list or log selects it everywhere.

Related: `maestro-architecture` (HANDOFF routing, channel file lifecycle), `workflow-view` (the `/workflows` authoring view).

| Sub-concept | Covers |
| --- | --- |
| [`log-entry-schema.md`](sub-concepts/log-entry-schema.md) | `SessionLogEntry` per `kind`, the derived `Instance`, the loaded-skills field (`425`). |
| [`instance-correlation.md`](sub-concepts/instance-correlation.md) | How `buildInstances` segments by `origin` and attaches `input`/`offeredSkills`/`delivered` by `agent_id` within a `(p, h)` log window. |
| [`hook-writers.md`](sub-concepts/hook-writers.md) | The write side: each script's entries, registration, interim stops, SessionEnd cleanup. |
| [`tailing-and-tabs.md`](sub-concepts/tailing-and-tabs.md) | `tailSessionLogs`, `tails` vs `logSubscribers`, `reset` vs `end`, the renderer fold, worktree tabs. |
| [`panes.md`](sub-concepts/panes.md) | What each pane renders: icons, colors, badges, detail sections. |
| [`deleting-sessions.md`](sub-concepts/deleting-sessions.md) | The stale-session sweep, the tab ✕ and Clean up button, the liveness rule (`068`). |

## Data flow

```
hooks append → log.jsonl
MAIN (main/ipc.ts startTail): one tailSessionLogs(allowedProjectRoots()) poll loop per window
  → log:init / log:entry / log:end, tagged {projectRoot, sessionId}; log:reset is untagged = "drop everything"
RENDERER SessionLogProvider (mounted in __root.tsx, so live on every page)
  → reduceSessionLog → Map<`${projectRoot}::${sessionId}`, SessionRecord>
SessionLogPage (routes/session-log.tsx): project state, `deletable` + `titles` (30s polls), handleDelete,
  `view` ("main" | worktree path). Does NOT own selection.
SessionLogPanes (one instance per view, so its state is per view): selectedKey via pickSelection,
  buildInstances(selected.entries) → Instance[], activeId (reset to null when the tab changes),
  cwd = the selected TAB's projectRoot, not the open project
```

Worktree views use a separate stream (`worktree-log:*`, `WorktreeLogProvider`) feeding the same `SessionLogPanes`.

## Session tabs

- Order (`orderSessions`): current project, then recents in `project:get` order, then start time.
- Label: project name, start date + time, and a title. Title priority: (1) the H1 of `session.json`'s `active_task` file, else its filename; (2) the `claude --resume` title from the transcript (user rename > AI title > summary); (3) derived in the renderer by `sessionTitle` (first dispatch's message, else agent, else origin, else `Session <id8>`). (1) and (2) come from `core/session-title.ts` via `sessions:titles`.
- An ended session's tab stays, dimmed "(ended)". The ✕ shows on any tab that is **not running**: ended, or listed by `sessions:deletable` (a crashed session never emits `end`, so its tab looks live). It **deletes the session directory**, not just the tab. Worktree views pass no `onDelete`, so never show ✕.
- No sessions: `SessionLogPanes` renders its `empty` node instead of the panes ("No live sessions in any known project" for main, a removed / no-log notice for a worktree).

## File map

Relative to `apps/maestro/src/`.

| Concern | File |
| --- | --- |
| Route: view switch, delete confirm, polling, empty state, `WorktreeView` | `renderer/src/routes/session-log.tsx` |
| Tab selection, resizable panes, scroll-sync | `renderer/src/components/session-log-panes.tsx` |
| Tab bars; Clean up button | `renderer/src/components/{session-log-tabs,worktree-tab-bar,clean-sessions-button}.tsx` |
| Left / center / right pane | `renderer/src/components/session-log-{cards,view,detail}.tsx` |
| Context badge; interim-settled row | `renderer/src/components/{context-usage,interim-settled-row}.tsx` |
| Pure transforms: `buildInstances`, `humanizeLog`, `logRows`, `notLoadedSkills`, `parseSkillsTriage` (old-log fallback), `receivedCount` | `renderer/src/utils/session-log.ts` |
| Main-stream state: provider, `reduceSessionLog`, `pickSelection`, titles, ordering | `renderer/src/utils/session-log-context.tsx` |
| Worktree state: `WorktreeLogProvider`, `reduceWorktreeTabs` | `renderer/src/utils/worktree-log-context.tsx` |
| Tails, subscribers, IPC handlers (`startTail`, `retargetTails`, `allowedProjectRoots`) | `main/ipc.ts` |
| Channel contract (`log:*`, `worktree-log:*`) | `shared/ipc.ts` |
| `tailSessionLogs`, `parseLogLines`, `dedupeProjectRoots`, legacy `tailSessionLog`/`sessionLogFileFor` | `core/session-log.ts` |
| Session paths and id validation | `core/session-paths.ts` |
| `SessionLogEntry`, `ChannelDelivery` types | `core/contracts.ts` |
| Tab titles | `core/session-title.ts` |
| Sweep and delete rules; their IPC decisions (`070`; `main/ipc.ts` only injects state and the retarget callback) | `core/session-sweep.ts`; `core/session-ipc.ts` |
| Worktree listing and the viewing-root gate; per-(window, tab) tail registry | `core/worktree-list.ts`; `core/worktree-tabs.ts` |
| Loop-back resume target read from the log (`039`; skips `meeting`/`owner_run` entries) | `core/agent-runs.ts` |
| Run's loaded skills (`loaded_skills`, `425`) | `core/loaded-skills.ts` |
| Writers | `plugins/maestro/scripts/` (repo root), see `hook-writers.md` |

Tests: `test/core/{session-log,session-ipc,worktree-tabs,worktree-isolation}.test.ts`, `test/renderer/worktree-log-context.test.ts`, `test/core/loaded-skills-425.test.ts`. Not log concerns despite the name: `core/worktree.ts`, `worktree-adoption.ts` and `worktree-write-guard.ts` (see `task-queue`).

## Things that bite

- **An empty page is the normal between-sessions state.** The log is deleted at SessionEnd, but only on a *final* end: a resumable `reason` (`prompt_input_exit`, `other`, `resume`; `077`) keeps the directory, so that tab stays "live" until swept or deleted. A crash or kill skips SessionEnd and also leaves the directory.
- **An ended tab is capped.** At most `MAX_RETAINED_ENDED` (3) ended sessions are kept across all projects, the oldest evicted first. A project switch or forget drops everything through `log:reset` instead of ending sessions one by one.
- **Status comes only from the SubagentStop handoff entry** (`maestro-subagent-log.js`; tool-call entries carry no outcome). If that hook is not registered, every step has `status: null` and shows a green check. An agent that exits without a parseable `HANDOFF:` line is `"unknown"` (yellow). A stop with **no `agent_type`** is a `transition` (neutral grey), not a failure.
- **`/maestro`'s backlog (`channels:pending`, `pendingLanes()` in `core/handoff-channels.ts`) is a different read.** It lists undelivered files still in `.claude/channels/`; this route shows deliveries already made, from the log. Neither reads the other's source.
