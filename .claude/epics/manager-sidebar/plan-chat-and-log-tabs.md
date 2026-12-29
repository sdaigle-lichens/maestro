# Plan (approved, tasks 442 and 443 written): worker tabs, logs in the chats, session log page dropped

Status 2026-12-29: reviewed by plan-reviewer (F1 to F9, all agreed by the manager); approved by the user 2026-12-29 with closed logs kept 7 days.
Order: 440 merged, 441 merged, then A, then B. Two tasks: too big for one run, and worker chats are usable before the log redesign.

User's words: keep only current sessions in view; a tab per ongoing worker in the manager's header with the manager chat's
display; each chat has its log view; the session log page is dropped; live non-manager sessions get their own section; no
archive page (the user asks Claude to display or search closed logs).

## A. The manager page has a tab for each ongoing worker, showing its chat (blocked by 441)

- Header tabs: the manager, then one per worker with no `finished_at` (epic workers; a lone-task manager's worker). Label: task
  number and title, plus state. Pane gone: "not running" (F6). A finished worker's tab goes; if open, back to the manager's tab
  with one line.
- Same display through the shared components, not a copy. Read only: no reply box, option list or menu buttons; "Open in herdr".
- Separate read-only path in core (manager key + worker name, checked against the epic state). It never returns a target reply,
  pick or menu accept; `resolveManagerTarget` keeps refusing workers (tests).
- Host worker: recorded pane -> live herdr pane -> its session id. Pane must be live, in the same main checkout, not recorded for
  another unfinished worker; else "no readable conversation" and "Open in herdr" disabled; one test per case (F2).
- Docker worker: kept transcript folder on the host (`workerTranscriptDir`, newest session per `resumableSession`). Try a
  read-only SDK `sessionStore` first (alpha, unverified); own tolerant parser only if that fails, reusing 441's code (F1).
- Worker files are untrusted: no links followed, size cap, malformed lines skipped (tests, redacted recorded examples).
- Live updates: watch the shown workers' panes too (`main/managers-rail.ts`, `core/managers-live-updates.ts`); state the expected
  delay; a worker event does not re-read the manager's transcript (F5). Only the open tab's conversation is read.
- Surfaces: core/manager-page.ts (guarded), a new core worker reader, core/managers.ts, the two live-update files, shared/ipc.ts,
  main/ipc.ts, preload, routes/manager.$key.tsx and extracted components, tests, managers-rail skill, manager-page sub-concept.

## B. Every live session shows its log in its chat view, other live sessions get a sidebar section, the log page is gone (blocked by A)

- Chat / Log switch on every tab (F9: user's choice, switch recommended). Log = that session only, panes adapted to the width.
- Main resolves the log folder from manager key + worker name (Docker: the task worktree; else session paths and worktree
  pointer), never from a renderer path. Tests: Docker worker, project not in the recent list, linked worktree (F4).
- Logs are untrusted like transcripts: no links, size cap, malformed lines skipped (F7). One tail, only the open log.
- "Other sessions" in the sidebar: live sessions not already shown as a manager or in a live manager's tabs, workers whose manager
  is closed included (F3). Source: live herdr panes plus fresh heartbeats, current and recent projects and their linked
  worktrees. Works with herdr unavailable, then lists every session with a fresh heartbeat (F8). Read only, chat and log.
- Closed sessions appear nowhere; one that comes back after host sleep reappears.
- Removed: the route, nav link, worktree tab bar, session tabs, manual delete, Clean up button, unused streams, IPC and
  providers. `top-nav.tsx` uses the log context's `connected`: remove or re-source it. Clean-up at app start stays.
- Closed logs: user's choice, keep 7 days (recommended; also changes the final-SessionEnd deletion, so plugin change and version
  bump; check claims, tasks.json and the session name record against a kept folder) or keep today's rule.
- Surfaces: routes/session-log.tsx, session-log-* components, log contexts, top-nav.tsx, managers-rail.tsx, managers-context,
  core/session-log.ts, session-sweep.ts, worktree-tabs.ts, managers.ts, shared/ipc.ts, main/ipc.ts, preload, dev-stub, tests,
  log-view and managers-rail skills; with the 7 days: the SessionEnd hook and plugin.json (version).
