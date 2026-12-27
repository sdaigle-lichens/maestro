# Tailing and the tab state machine

How main discovers session logs across projects, and how the renderer folds the events into tabs.

## Which log files (`065`)

`startTail` (`src/main/ipc.ts`) calls `tailSessionLogs` (`src/core/session-log.ts`), which walks **every**
session directory under every allowed root and tracks a line count per permanent `(projectRoot, sessionId)`.

**Don't route the live view through `sessionLogFileFor` / `tailSessionLog`.** That single-session pair (it
falls back to the newest log by mtime) is kept and exported only for the differential coverage in
`test/core/session-log.test.ts`.

**A line count is a position in a file, not in a path.** When the mtime-resolved path flipped to a *longer*
sibling log, `entries.slice(lineCount)` spliced one session's tail onto another's entries, and nothing looked
wrong. `tailSessionLog` guards this by treating a path change as a truncation (`reset` + `init`).
`tailSessionLogs` needs no guard because its keys never change file. A new reader that caches a position by
resolved path brings the bug back.

## The tail

- **It polls, it does not `fs.watch`**: watch APIs are unreliable with rename-writes and network or
  virtualised filesystems.
- **Roots come from `allowedProjectRoots()`** (`state.current` + `state.recent`), never `process.cwd()`.
- **`window.maestro.log.subscribe` is single-owner.** Main keeps one tail per `webContents.id` in `tails`, so
  a second subscriber _steals_ it and the first unsubscribe stops it for both. The owner is
  `SessionLogProvider`; everything else uses `useSessionLog()`. A test pins the call site to that file.
- **`tails` ≠ `logSubscribers` (`038`).** `tails` = windows with a running watcher; `logSubscribers` =
  windows that asked for one. A window that subscribes with no project open gets an empty `logInit` and never
  enters `tails`, so `retargetTails` must iterate `logSubscribers`: over `tails.keys()` that window's log
  stays dead for its whole life, and over `BrowserWindow.getAllWindows()` it would start tails nobody asked
  for. `logSubscribe` adds to the set *before* calling `startTail`; `logUnsubscribe` and the window's
  `destroyed` listener remove.
- `/maestro-tasks` has its own deliberate copy of this shape (`tailTasks` in `core/tasks.ts`,
  `tasks:subscribe`), subscribed route-locally. See `task-queue`.

## `reset` vs `end`

- **`end` = this one session ended: keep the tab, grey it.** Sent when its directory disappears (a final
  SessionEnd; a resumable one keeps the directory, `077`). A log that shrinks is `end` then a fresh `init`. A
  directory without a `log.jsonl` yet is not live.
- **`reset` = wholesale rebuild: drop everything, an `init` burst follows.** Sent only by `startTail`
  (subscribe, project switch or forget, sweep/delete, worktree tab open/close), always *before* it rebuilds
  the watcher.
- **Forgetting a project never fires a per-session `end`.** `announce()` (`project:pick`/`open`/`forget`)
  calls `retargetTails()`, and the burst repopulates only what is still allowed. A consumer never needs to
  compare against the project list to tell the two apart.

## The renderer fold (`session-log-context.tsx`)

All pure and testable without Electron:

- **`reduceSessionLog(sessions, event, now?)`**: `reset` clears; `init` creates a `live` record; `entry`
  appends (no-op for an untracked session) and sets `status: "live"`, so **a late entry revives an ended
  tab** (`endedAt` stays until the next `init`); `end` marks it `ended` with `endedAt` and evicts the oldest
  beyond `MAX_RETAINED_ENDED = 3`, counted across all projects.
- **`pickSelection(sessions, currentKey)`** keeps the selected tab while it exists, else the most recently
  active LIVE session, else the most recent of any status, else `null`.
- **`startedAt` / `lastActivityAt`** are the first / last entry's `ts`. `firstSeenAt` (receipt time of
  `init`) is only the fallback while the log is empty: the IPC contract has no directory creation time.

There is no loader: the first paint is empty until main's `init` arrives. A loader would race the
subscription.

## Worktree tabs (`075`)

A session run in a git worktree (`074`) logs inside that worktree.

**Viewing roots.** A worktree is a *separate* class of root, not part of `allowedProjectRoots()`.
`resolveWorktreeRoot(openProject, requested)` (`core/worktree-list.ts`) accepts a path **only if
`git worktree list` names it as a linked worktree of the open project** (`samePath`, symlink-safe) and
returns it as git spells it. Anything else is `{ok:false}` and starts nothing. **Never fall back to the main
log**: that would show another run under the wrong tab. Hand-made worktrees qualify like Maestro's; Maestro's
pointer files are not used for listing.

**One tail per (window, tab).** `createWorktreeTabs` (`core/worktree-tabs.ts`) gives each tab its own
`tailSessionLogs` over `[worktreeRoot]` plus a state timer. Main keeps these in `worktreeTabs`, **apart from
`tails`/`logSubscribers`**, so a project switch and `log:reset` cannot reach them. `open(path)` is idempotent
and validated against the open project *at call time*: a tab opened before a switch keeps streaming but
cannot be re-opened after it. Closed by `worktree-log:close`, window `destroyed`, or `disposeIpc`.

**`skipSession` prevents a double tab.** `startTail` passes `tailSessionLogs` a `skipSession(projectRoot,
sessionId)` that hides a main-project session whose `worktree.json` pointer (`readWorktreePointer`) names a
worktree this window has open. A skipped session gets no `init` and no `end`. The answer changes when a tab
opens or closes, so `worktree-log:open`/`close` call `startTail` again.

**States** (`WorktreeTabState`, on `worktree-log:state`): `live`; `no-log` (worktree exists, no session log);
`removed` (directory gone, checked every tick, or git no longer lists it, checked every `gitCheckMs` = 5s; an
*empty* git answer means "failed", never "removed"). A removed tab's root list becomes `[]`, so its sessions
all end. The renderer shows an explicit notice and offers close for removed ones.

**`WorktreeLogProvider`** (`worktree-log-context.tsx`, inside `SessionLogProvider`) polls
`worktreeLog.list()` every 7s and on `project.onChanged`, and opens each worktree with `hasLog` (false for a
prunable one). `reduceWorktreeTabs` folds the state, reusing `reduceSessionLog` per tab. Traps:

- **Subscribe before any `open`**: init events fire synchronously during `open`.
- **`listed` only adds tabs, never removes.** After a project switch the list describes the *new* project, and
  an open tab must survive. Only `closed` / `open-failed` (pending tabs) remove.
- **Don't share `log:*` channels or `onReset` with worktree events**: `log:reset` would kill the tabs on every
  project switch.
- A closed but still listed worktree stays in the `opened` set so polling doesn't re-add it; roots git stops
  listing are forgotten, so a worktree re-added at the same path reopens.
