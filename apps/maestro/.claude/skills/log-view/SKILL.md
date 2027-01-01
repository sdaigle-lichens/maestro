---
name: log-view
description: "The Log tab of a chat view (443): the Chat / Log switch, log folder lookup, the one-tail-per-window stream, the three panes, card derivation, the hooks writing log.jsonl. Use when the Log tab is empty or greyed, a status or delivery is missing, a card is wrong, or a session folder is missing."
metadata:
  type: concept-skill
  version: "3.35"
  last-update: 1e37012778e4e320bc89ede1deb6b7c1b9494e7e
  cleaned-size: 7308
  cleaned-sub-size: 26433
---

# Log View

The **Log** tab of a chat view. It shows one session's `log.jsonl`, the append-only file the runtime's hooks write to `<root>/.claude/maestro_sessions/<session_id>/log.jsonl` (one per Claude Code session, `064`, subagents included). Only one session's log is shown at a time, in the chat view that asked for it (`443`).

Where the tab appears:

| Chat view | Log tab ref |
| --- | --- |
| The manager page's own tab | `{kind: "manager", key}` |
| A worker's tab on the manager page | `{kind: "worker", key, worker}` |
| An "Other sessions" page (`/session/$id`) | `{kind: "other", id}` |

Each tab's Chat / Log choice is kept while its page is open (`ChatLogSwitch`, `utils/chat-log-view.ts`); a tab never switched shows its chat. Left/Right/Home/End move the switch.

## Data flow

```
hooks append → <root>/.claude/maestro_sessions/<id>/log.jsonl
RENDERER SessionLogPanel (components/session-log-panel.tsx) mounted with a ref
  → sessionLog:open(ref)   never a path; a new ref is a new open, unmount closes it
MAIN src/main/session-logs.ts: ONE tail per window; open replaces it; sessionLog:close or the window's
  destroyed event stops it; every event carries the open's token
  → sessionLog:init / sessionLog:entries / sessionLog:gone
RENDERER reduceLogTail (utils/session-log-tail.ts) → entries → buildInstances → three panes
```

Only the open Log tab is tailed. Main reads the folder with `tailSessionLogFile` (`core/session-log.ts`), which keeps every read inside the folder (no link at or above it) and skips lines that are not JSON objects with a string `origin`.

## Folder resolution (`core/live-sessions.ts`)

The renderer names what it wants; main decides the folder from recorded state, each call:

| Ref | Resolved from |
| --- | --- |
| manager key | `resolveManagerTarget`, then `locateManager`: the manager's live pane, else its recorded session. A `/clear` moves it to the new session. |
| worker key + name | `resolveWorkerTarget`, then the worker's recorded pane (its session id) or, for a Docker worker, its kept transcript in its task worktree. |
| other id | checked against the other-sessions list computed at the moment of the open (`listOtherSessions`); its folder is fixed for that open. |

An unresolved ref answers `unknown` (or `finished` for a worker that has ended). A session whose folder is missing shows the `gone` state.

## Panes

Three panes at the widest width, two from `LOG_TWO_PANES_MIN_WIDTH` (600 px), one below that (`logPaneLayout`). The width is the Log tab's own, not the window's. Left: step list. Centre: framed log. Right: Input / Process / Output detail. Selecting a step in one selects it in all three.

## Retention

A final `SessionEnd` keeps the session folder: it writes `ended.json`, releases the session's claims and drops its `run_id` (`session-end.ts`). The app-start sweep (`sweepStaleSessions`, `main/ipc.ts`) deletes any session folder whose last activity is older than 7 days (`SESSION_SWEEP_IDLE_CAP_MS`), ended or not. So a log stays readable after its session ended, for up to 7 days; then its Log tab goes `gone`. A resumable end (`prompt_input_exit`, `other`, `resume`) keeps the folder the same way, without the marker. Nothing in the app deletes a folder on request.

## File map

Relative to `apps/maestro/src/`.

| Concern | File |
| --- | --- |
| Log tab component: open, subscribe, close, layout measure | `renderer/src/components/session-log-panel.tsx` |
| Chat / Log switch | `renderer/src/components/chat-log-switch.tsx`, `renderer/src/utils/chat-log-view.ts` |
| Tail state, reducer, held pushes, `logPaneLayout` | `renderer/src/utils/session-log-tail.ts` |
| Three panes | `renderer/src/components/session-log-{cards,view,detail}.tsx` |
| Pure transforms: `buildInstances`, `humanizeLog`, `logRows`, `notLoadedSkills`, `latestContextUsage` | `renderer/src/utils/session-log.ts` |
| One tail per window, IPC handlers | `main/session-logs.ts` |
| Channel contract (`sessionLog:*`) | `shared/ipc.ts` |
| `tailSessionLogFile`, `parseLogLines`, `readSessionLog`, `SESSION_LOG_MAX_BYTES` | `core/session-log.ts` |
| Ref resolution, folder location, other sessions list | `core/live-sessions.ts` |
| Ended marker, final and resumable end | `core/session-end.ts`, `core/session-paths.ts` (`SESSION_ENDED_NAME`) |
| 7-day sweep | `core/session-sweep.ts` |
| Writers | `plugins/maestro/scripts/` (repo root), see `hook-writers.md` |

Tests: `test/core/session-log.test.ts`, `test/core/live-sessions-443.test.ts`, `test/core/session-end-443.test.ts`, `test/renderer/session-log-tail.test.ts`, `test/renderer/chat-log-view-and-other-sessions.test.ts`.

## Things that bite

- **An empty Log tab is the normal between-sessions state.** The folder is kept after a session ends, but an unresolved ref (no pane, no recorded session) shows nothing: `gone`.
- **A closed session's log stays only 7 days** after its last activity, then the sweep deletes the folder. A late hook of a swept session logs nothing (`451`, `sub-concepts/deleting-sessions.md`).
- **The ended marker is what stops a closed session counting as live.** A folder marked ended is not in "Other sessions" and holds no claim; a resumed session removes the mark when it starts.
- **Status comes from the SubagentStop handoff entry** (`maestro-subagent-log.js`; tool-call entries carry no outcome), with one exception: a hand-back that landed after an interim stop gives the run's card its label and status through its `interim_settled` line (`457`, `sub-concepts/instance-correlation.md`). If that hook is not registered, every step has `status: null` and shows a green check. An agent that exits without a parseable `HANDOFF:` line is `"unknown"` (yellow). A stop with **no `agent_type`** is a `transition` (neutral grey), not a failure.
- **The Log tab is not a channel backlog.** `pendingLanes()` lists undelivered files still in `.claude/channels/`, and no desktop page lists them now; the Log tab shows deliveries already made, from the log.
