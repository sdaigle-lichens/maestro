---
name: log-view
description: "Explains how the /session-log view in the Maestro desktop app is built end-to-end: a tab bar (065) grouping one tab per LIVE SESSION by project — current project plus every recent one, not just the open one — above the thin left step list, the center framed log pane, and the right Input/Process/Output detail panel; how log entries map to Instance segments within whichever tab is selected; how channel_delivery entries (`037`) attach to the RECEIVING instance rather than the sender; how a resumed agent's two cards (`039`) are each correlated to their own run by bounding every agent_id lookup by log position (`042`); how an ended session keeps a greyed, capped, evictable tab instead of vanishing; how a project being forgotten forces a full tab-bar reset rather than a per-session end; and how the maestro-session-log.js / maestro-subagent-log.js / maestro-inject-agent-context.js hooks write the log each tab reads — which since `064` is the PER-SESSION .claude/maestro_sessions/<session_id>/log.jsonl, one fixed file per session for its whole life, discovered across the current-plus-recent project allow-list by tailSessionLogs() (065) rather than resolved by mtime. Use when the user is working inside apps/maestro and asks how the session-log view or its tabs work, how cards/instances are derived, where SUCCESS/FAILURE comes from, why the log or a tab is empty, why a tab disappeared or greyed out, why a step has no status icon, how dispatch/handoff entries are produced by the hooks, why a delivered channel payload does or doesn't show up on the right card, or how a resumed agent's (`039`) two cards each get their own run's input/offeredSkills/deliveries (`042`)."
metadata:
  type: concept-skill
  version: "3.12"
  last-update: fa9f2259bdc5918bf08b5ffbdd081bbab952caaf
---

# Log View

The `/session-log` route (`src/renderer/src/routes/session-log.tsx`) is a **read-only debugger** for Maestro workflow sessions. Since `065` it shows **one tab per live session, across every project the app knows about** (the current project plus the recent-projects list) — not just the open one. Each tab reads its own `<projectRoot>/.claude/maestro_sessions/<session_id>/log.jsonl` (`064`) and, once selected, presents it in three panes: a **thin left step list** (step names with status icons), a **center framed log** (humanized tool calls per step in rounded bordered sections), and a **right detail panel** (Input/Process/Output for the selected step). Clicking a step in any pane selects it across all three; switching tabs swaps which session's entries those three panes render, without touching the other tabs' state.

Since `075` there is also a **top-level tab bar above all of that** (`WorktreeTabBar`): "Main checkout" (everything above) plus one tab per linked git worktree of the open project that has a session log. Each worktree tab renders its own session tab bar + three panes over only that worktree's sessions, from its own tail, and shows an explicit removed / no-log notice instead of ever falling back to the main log. Worktree tabs are not retargeted on a project switch.

This is the **read side** of the Maestro runtime: it displays what the hook scripts write. See the `maestro-architecture` skill for the full HANDOFF routing contract, and the `workflow-view` skill for the sibling `/workflows` authoring view.

| Sub-concept | Covers |
| --- | --- |
| [`sub-concepts/log-entry-schema.md`](sub-concepts/log-entry-schema.md) | The `SessionLogEntry` JSONL shape per `kind`, the derived `Instance`, and the skills-triage audit (`offeredSkills` vs `skillsTriage` vs `unaccountedSkills`). |
| [`sub-concepts/instance-correlation.md`](sub-concepts/instance-correlation.md) | How `buildInstances` segments by `origin` and correlates `input`/`offeredSkills`/`delivered` by `agent_id` bounded to a `(p, h)` log window (`042`, `039`, `037`). |
| [`sub-concepts/hook-writers.md`](sub-concepts/hook-writers.md) | The write side: the three hook scripts, their entry formats, `hooks.json` registration, SessionEnd cleanup, and why status needs `maestro-subagent-log.js`. |
| [`sub-concepts/tailing-and-tabs.md`](sub-concepts/tailing-and-tabs.md) | `tailSessionLogs` vs the legacy single-session tail (`064`/`065`), the poll loop, `tails` vs `logSubscribers` (`038`), the `reduceSessionLog`/`pickSelection` tab state machine, and **worktree tabs** (`075`): `resolveWorktreeRoot`, the per-(window, tab) `worktreeTabs` registry, `skipSession`, `WorktreeLogProvider`, live/no-log/removed states. |
| [`sub-concepts/panes.md`](sub-concepts/panes.md) | What each of the three panes renders: icons, colors, badges, and the detail panel's sections. |

## Layout

```
┌──────────────────────────────── TopNav (top-nav.tsx) ────────────────────────────────┐
│ Workflows | Rules | Session Log                                                  ☀    │
├────────────────────────────────── SessionLogTabs (065) ──────────────────────────────┤
│ [● proj-a Sep 29 10:02 / title] [● proj-a Sep 29 10:14 (ended) / title ✕] …   [Clean up sessions] │
├────────────┬─────────────────────────────────────┬──────────────────────────────────┤
│ Left       │ Center — SessionLogView              │ Right — SessionLogDetail          │
│ Cards      │ (session-log-view.tsx)               │ (session-log-detail.tsx)          │
│ (cards.tsx)│                                      │                                   │
│            │  Agents Flow                 ● live  │  Logs: Backend (1)                │
│ Workflow   │                                      │                                   │
│            │  ┌────────────────────────────────┐  │  Input                            │
│ ✓ Main Ses │  │ Main Session                   │  │  Create a button component…       │
│ ✓ Backend  │  │ - calling `backend` agent      │  │  Delivered from @scribe  channel   │
│ ✓ Human R  │  │ - …                            │  │  Process                          │
│ ✗ Test     │  └────────────────────────────────┘  │  - [Backend]: read file `…`       │
│ ✓ Backend  │                                      │  - [Backend]: wrote file `…`      │
│ ✓ Test     │  ┌════════════════════════════════┐  │  - …                              │
│ ⚠ Reviewer │  ║ Backend (1)  ⤓1     «green»    ║  │                                   │
│ ✓ Scribe   │  ║ - calling backend agent        ║  │  Output                           │
│            │  ║ - [Backend]: read file `…`     ║  │  Created a button component …     │
│            │  ║ - [Backend]: wrote file `…`    ║  │                                   │
│            │  └════════════════════════════════┘  │                                   │
│            │                                      │                                   │
│            │  ┌────────────────────────────────┐  │                                   │
│            │  │ Human Review                   │  │                                   │
│            │  │ - …                            │  │                                   │
│            │  └────────────────────────────────┘  │                                   │
│            │                                      │                                   │
└────────────┴─────────────────────────────────────┴──────────────────────────────────┘
   180px                     1fr                                320px
   (defaults: both side panes drag-resize via `usePanelResize` — left 140-400px, right 240-1120px)
```

**No workflow selector and no YAML preview toggle** — TopNav is rendered bare (no `workflowSelector` or `onPreviewToggle` props). The **tab bar** (`session-log-tabs.tsx`, `065`) sits above the three panes: one tab per session, ordered by project (current first, then recents in `project:get` order; roots de-duplicated by `orderSessions`) then start time. Each tab shows **project name, start date + time and a title** (line 2), truncated with the full text in the tooltip. Title priority: **(1) the session's active maestro task name** (H1 of the `active_task` file in `session.json`, else its filename), **(2) the `claude --resume` title** from the Claude transcript (user rename > AI title > summary), **(3) a renderer-derived title** (`sessionTitle`: first dispatch's message, else agent, else origin, else `Session <id8>`). Resolved by `src/core/session-title.ts` via `sessions:titles`, re-queried on session-set change and every 30s. An **ended** session's tab stays, dimmed with an "(ended)" label. The **✕ button appears on any tab that is not running** — ended, or listed by `sessions:deletable` (a crashed session never emits `end`, so its tab stays "live" but is deletable) — and it **deletes the session directory** (see Deleting stale sessions), not just the tab. Worktree tabs pass no `onDelete`, so their session tabs never show a ✕. A **Clean up sessions** button (`clean-sessions-button.tsx`) runs the same sweep as app start: icon only, pinned at the tab bar's right end (the tabs' `actions` slot, outside the scrolling tabs, as tall as a tab), and with its label in the empty state, which has no tab bar. When there are no tracked sessions in any known project, the whole three-pane layout is replaced by an **empty state**: a centred `ScrollIcon` + "No live sessions in any known project" message ("A tab appears here while a Maestro session is running, in this project or a recent one.") + a `● live / ○ connecting…` indicator.

## Data flow

```
App-wide (src/renderer/src/routes/__root.tsx)
  <SessionLogProvider>  (src/renderer/src/utils/session-log-context.tsx)
    └── window.maestro.log.subscribe({ onInit, onEntry, onEnd, onReset })
          MAIN process (src/main/ipc.ts) owns ONE poll loop per window:
          tailSessionLogs(allowedProjectRoots, …) walks every session dir
          under every project in the current+recent allow-list and pushes,
          per (projectRoot, sessionId):
          `log:init` / `log:entry` / `log:end` — `log:reset` is untagged
          and means "drop everything" (see sub-concepts/tailing-and-tabs.md)
          state: Map<sessionKey, SessionRecord> (keyed by `${projectRoot}::${sessionId}`)
                                     │
          reduceSessionLog(prev, event) — the ONE pure fold, unit-tested alone
          (see sub-concepts/tailing-and-tabs.md)
                                     │
       ┌─────────────────────────────┘
       ▼
SessionLogPage (src/renderer/src/routes/session-log.tsx)
  const { sessions, connected, dismiss } = useSessionLog()   // sessions: SessionRecord[]
  owns: project state, `deletable` (sessions:deletable, 30s), `titles` (sessions:titles, 30s),
        handleDelete, and `view` ("main" or a worktree path) — NOT selection
  view === "main" → <SessionLogPanes sessions=… empty={mainEmpty} tabActions=<CleanSessionsButton iconOnly/> />
  view === worktree → <WorktreeView> → the same SessionLogPanes over that tab's sessions
       │
       ▼
SessionLogPanes (components/session-log-panes.tsx) — one instance per view, so state is per view
  selectedKey state, kept stable by:
    useEffect(() => pickSelection(sessions, selectedKey))    // the OTHER pure function
  selected = sessions.find(sessionKey(s) === selectedKey)
  instances = useMemo(() => selected ? buildInstances(selected.entries) : [])  → Instance[]
  activeId state (which step is selected; reset to null when the tab changes)
  cwd = selected?.projectRoot ?? fallbackRoot   // the TAB's own project, not the open one
       │
       ├──▶ SessionLogTabs (065, above the 3 panes)
       │      one tab per session, ordered by orderSessions(), onSelect(key) → setSelectedKey
       │      onDelete(projectRoot, sessionId) → the route's handleDelete → sessions.delete(...)
       │        (non-running tabs; `not-found` → dismiss(...) just drops the tab)
       │
       ├──▶ SessionLogCards (left) / SessionLogView (center) / SessionLogDetail (right)
       │      render `instances` + `activeInstance` — see sub-concepts/panes.md
       │
       └── sessions.length === 0 → renders the `empty` node instead ("no live sessions in
           any known project" for main; a notice for a worktree — see Layout)

TopNav (every Maestro page): "● Session Log" dot driven by useSessionLog().connected
```

The upstream writers that produce those entries — `maestro-session-log.js` (PreToolUse),
`maestro-subagent-log.js` (SubagentStart/Stop), `maestro-inject-agent-context.js` (SubagentStart,
`channel_delivery`) and `maestro-session-cleanup.sh` (SessionEnd) — are in
[`sub-concepts/hook-writers.md`](sub-concepts/hook-writers.md). All four append to **one file per
Claude Code session** since `064` — including every subagent a run spawns, which is what makes
`agent_id` correlation possible at all.

## File-by-file map

Renderer paths are relative to `apps/maestro/`.

| Concern                                                                                                                        | File                                                                                  |
| ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------- |
| Route: `view` switch, delete confirm, `deletable`/`titles` polling, main empty state, `WorktreeView` + removed/no-log notices   | `src/renderer/src/routes/session-log.tsx`                                             |
| **Tab bar** — one tab per session (project, date/time, title), ended dimming, ✕ delete on non-running tabs (`065`, `068`)      | `src/renderer/src/components/session-log-tabs.tsx`                                    |
| **Clean up sessions button** — runs `sessions:clean`, toasts the removed count                                          | `src/renderer/src/components/clean-sessions-button.tsx`                               |
| **Stale-session sweep + explicit delete** — `sweepStaleSessions`, `deleteSession`, `listDeletableSessions` (`068`)            | `session-sweep.ts` in `apps/maestro/src/core/`                                        |
| **Sweep / delete / title IPC decisions** — `composeAllowedRoots`, `titlesForRefs`, `sweepAndRetarget`, `deleteAndRetarget`; `main/ipc.ts` only injects project state and the retarget callback (`070`; tests `test/core/session-ipc.test.ts`) | `session-ipc.ts` in `apps/maestro/src/core/` |
| **Tab title resolution** — task H1 > `claude --resume` transcript title (`068`)                                               | `session-title.ts` in `apps/maestro/src/core/`                                        |
| **Top-level view switch** — "Main checkout" + one tab per worktree with a log (`075`) | `src/renderer/src/components/worktree-tab-bar.tsx` |
| **`SessionLogPanes`** — session tab bar + resizable 3-pane grid, tab selection (`pickSelection`), `activeId`, scroll-sync, `buildInstances`, for a given `SessionRecord[]`; the main view and each worktree view render their own instance (`075`) | `src/renderer/src/components/session-log-panes.tsx` |
| **`WorktreeLogProvider`** / `useWorktreeLog()` / pure `reduceWorktreeTabs` — worktree-tab state, separate from `SessionLogProvider` (`075`; tests `test/renderer/worktree-log-context.test.ts`) | `src/renderer/src/utils/worktree-log-context.tsx` |
| **Worktree listing + viewing-root gate** — `parseWorktreeList`, `listWorktrees`, `linkedWorktrees`, `samePath`, `resolveWorktreeRoot` (`075`) | `worktree-list.ts` in `apps/maestro/src/core/` |
| **Per-(window, tab) tail registry** — `createWorktreeTabs`, `describeWorktrees`, `worktreeHasLog`, removed/no-log/live state (`075`; tests `test/core/worktree-tabs.test.ts`, `worktree-isolation.test.ts`) | `worktree-tabs.ts` in `apps/maestro/src/core/` |
| Left step list with status icons (CheckCircleIcon/XCircleIcon/WarningIcon)                                                           | `src/renderer/src/components/session-log-cards.tsx`                                   |
| **Context-usage badge + detail header line** (`ContextUsageBadge`, `ContextUsageLine`) | `src/renderer/src/components/context-usage.tsx` |
| Center framed log pane, click-to-select, live indicator, per-section anchors                                                   | `src/renderer/src/components/session-log-view.tsx`                                    |
| Right detail panel: Input/Process/Output sections                                                                              | `src/renderer/src/components/session-log-detail.tsx`                                  |
| **The tail itself** — one poll loop per window, `tailSessionLogs(allowedProjectRoots, …)` walks every session across the current+recent allow-list and pushes `log:init`/`log:entry`/`log:end` per (projectRoot, sessionId); `tails` (running watchers) and `logSubscribers` (who asked, `038`) are separate sets | `src/main/ipc.ts` (`startTail`, `retargetTails`, `allowedProjectRoots`)               |
| **Worktree IPC** — `worktree-log:list/open/close` (invoke) and `worktree-log:init/entry/end/state` (push, `projectRoot` = worktree root); `worktreeTabs` map + `skipSession` wiring in `startTail` | `src/main/ipc.ts`, `src/shared/ipc.ts` (`IPC.worktreeLog*`, `IPC_EVENTS.worktreeLog*`, `window.maestro.worktreeLog`) |
| The typed channel contract — `log:init`/`log:entry`/`log:end` now carry `{projectRoot, sessionId, …}`; `log:reset` stays untagged and means "drop everything" | `src/shared/ipc.ts` (`SessionLogInitEvent`/`SessionLogEntryEvent`/`SessionLogEndEvent`, `log:subscribe`, `log:unsubscribe`) |
| App-wide subscriber: `SessionLogProvider`, `useSessionLog()`, the keyed `Map<sessionKey, SessionRecord>`, the pure `reduceSessionLog`/`pickSelection` | `src/renderer/src/utils/session-log-context.tsx`                                      |
| `parseLogLines` + legacy single-session `tailSessionLog`/`sessionLogFileFor` (kept for `test/core/session-log.test.ts`'s differential coverage; no longer what `/session-log`'s live tail uses) + the current `tailSessionLogs` (`065`) | `session-log.ts` in `apps/maestro/src/core/`                                          |
| The `SessionLogEntry` shape crossing the wire                                                                                  | `contracts.ts` in `apps/maestro/src/core/`, re-exported by `src/shared/ipc.ts`        |
| Pure transforms `buildInstances` + `humanizeLog` + `parseSkillsTriage` + `unaccountedSkills` + `Instance`/`SkillsTriage` types | `src/renderer/src/utils/session-log.ts`                                               |
| Top bar — nav links incl. `ScrollText` + global `●` live dot                                                                   | `src/renderer/src/components/top-nav.tsx`                                             |
| `titleFromName` — origin string → display name                                                                                 | `src/renderer/src/utils/text.ts` (re-export of `src/core/text.ts`)                    |
| Status colors (`text-maestro-success/danger/warning`, `border-maestro-*-strong`)                                               | `packages/styles/theme.inputs.css`                                                    |
| Worktree-path helpers the pointer relies on (`mainCheckoutRoot`, `isLinkedWorktree`, `worktreeBranchFor`, `freeformBranchFor`) | `worktree.ts` in `apps/maestro/src/core/` (not log concerns: the write guard `worktree-write-guard.ts`, `worktree-adoption.ts` — `188`'s `worktreeHolders`/`adoptionVerdict`, whether a new session may take over a task's existing worktree — and `281`'s `brokenRegistrations`/`recoveryCommands`/`formatBrokenRegistration` in `worktree.ts` itself, the broken-task-worktree report; see `task-queue`) |
| Loop-back resume target from the log — `agentRunsFromLog`, `hasCompletedRun`, `resumeTarget` (`039`); skips `meeting`/`owner_run` entries | `agent-runs.ts` in `apps/maestro/src/core/`                                           |
| **Writer — tool-call entries** (PreToolUse, matcher `.*`)                                                                      | `plugins/maestro/scripts/maestro-session-log.js`                             |
| **Writer — dispatch + handoff entries** (SubagentStart/Stop, matcher `.*`)                                                     | `plugins/maestro/scripts/maestro-subagent-log.js`                            |
| **Writer — `channel_delivery` entries** (SubagentStart, matcher `.*`)                                                          | `plugins/maestro/scripts/maestro-inject-agent-context.js`                    |
| The read-only `pendingLanes()` — `/maestro`'s undrained-backlog view, NOT this route's data (`037`)                            | `handoff-channels.ts` in `apps/maestro/src/core/`                             |
| Shared append helper (`appendSessionLog`, `readStdin`)                                                                         | `plugins/maestro/scripts/lib/maestro-session.cjs`                            |
| Hook registration (all three hooks registered here)                                                                            | `plugins/maestro/hooks/hooks.json`                                           |
| Source file (ephemeral, append-only, gitignored)                                                                               | `<projectRoot>/.claude/maestro_sessions/<session_id>/log.jsonl` (`064`)               |
| Path resolution + session-id validation (`sessionLogFileFor`, `sessionPathsFor`, `listSessionIds`)                             | `session-log.ts` / `session-paths.ts` in `apps/maestro/src/core/`                     |

## Things that bite

- **The log is ephemeral.** Deleted at SessionEnd by `maestro-session-cleanup.sh` — but only on a *final* end: `endSessionState` keeps the directory for a resumable `reason` (`prompt_input_exit`, `other`, `resume`; `077`), so that session's tab does not grey out and stays "live" until it is swept or deleted. Sessions that end without SessionEnd (crash, kill) are removed by the `068` sweep / ✕ instead. The desktop window outlives any session, so an empty page is the normal between-sessions state, not an error. The file only exists during and immediately after an active Maestro session.
- **Status comes exclusively from the SubagentStop handoff entry.** If `maestro-subagent-log.js` is not registered, all steps will have `status: null` and default to green checkmarks. If a real workflow agent (has an `agent_type`) exits without a parseable `HANDOFF:` line (crash, force-stop, broken Maestro contract), the status will be `"unknown"` (shown as yellow warning icon). A `SubagentStop` with **no `agent_type`** is instead logged as `kind:"transition"` (a neutral grey card) — a boundary that isn't a workflow handoff, not a failed agent, so it deliberately does **not** show a yellow warning.
- **`channels:pending` (the `/maestro` backlog view) is a DIFFERENT read of a DIFFERENT thing.** This route shows deliveries that already happened, reconstructed from the append-only log; `/maestro`'s `pendingLanes()` (`src/core/handoff-channels.ts`) shows undelivered files still sitting in `.claude/channels/`. Neither reads the other's data source, and neither writes anything — see `maestro-architecture` for the channel file lifecycle and `agents-view` for where a route's channel path (`.claude/channels/<scope>/<receiver>/<sender>.1.md`) is surfaced as a label.

## Deleting stale session directories (`068`)

A session that ends without SessionEnd leaves its directory (and a tab) forever. Two paths remove it, both in `src/core/session-sweep.ts`, framework-free, sharing one rule: **delete only on positive evidence of abandonment; ambiguous = live.**

| Path | Trigger | Idle cap |
| --- | --- | --- |
| `sweepStaleSessions(roots)` | app start (`registerIpc`) and the Clean up sessions button (`sessions:clean`, resolves to the removed count; 0 is normal) | **24h** (`SESSION_SWEEP_IDLE_CAP_MS`) |
| `deleteSession(roots, root, id)` / `listDeletableSessions(roots)` | the tab ✕ (`sessions:delete`, `sessions:deletable`) | **15 min** (`SESSION_DELETE_IDLE_CAP_MS` = `CLAIM_IDLE_CAP_MS`) — an explicit user action, so shorter |

**Confirm before deleting a non-ended tab.** The 15-minute rule cannot tell a crash from a session parked on a long human review. So in the renderer (`session-log.tsx`, `handleDelete`) a tab whose status is not `ended` gets a `window.confirm` ("may still be waiting for input") before `sessions:delete` is called; ended tabs delete immediately. The backend rule is unchanged.

- **Liveness = last activity**: newest mtime of the directory and its direct children (`log.jsonl`, `session.json`, `tasks.json`, and since `141` `heartbeat`). Task claims need no extra check (a live claim has a `heartbeat` within 3 min or, without one, a log within 15 min, inside both windows), so an open session waiting on the user is never deletable or swept.
- **Never deleted** ("cannot tell" = live): invalid session id, a symlink (never followed), the caller's own `CLAUDE_CODE_SESSION_ID`, any stat/readdir error, a future mtime (clock skew), a fresh empty directory. `deleteSession` also refuses roots outside `allowedProjectRoots()`; its reasons are `invalid | not-found | running | own-session | failed`.
- **Why 24h for the sweep**: deleting destroys `session.json` of a session possibly parked for hours on human review; a crash leftover is as removable a day later.
- **After a removal main calls `retargetTails()`** (`logReset` + fresh `init` burst) so the swept session has **no tab at all**. Without it `tailSessionLogs` would report the vanished directory as a per-session `end` and leave a greyed tab.
- **`dedupeProjectRoots`** (`session-log.ts`, exported via `core/index.ts`) collapses roots that resolve to the same real path (trailing slash, symlink, current project also in recents). `allowedProjectRoots()` and `tailSessionLogs` both use it; without it one session directory is discovered under two roots and shows as two tabs.
- Only session directories are swept — legacy flat files and `.gitignore` in `maestro_sessions/` are untouched.
