# Every live session shows its log in its chat view, other live sessions get a sidebar section, and the session log page is gone

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Desktop app. A change in core, main-process and renderer source code, the removal of a page with its navigation, streams and channels, the published session-end hook in the maestro plugin (with regenerated libraries and a version bump), tests, and the log-view and managers-rail skills.

User's words (2026-12-29): "each chat can have it's log view displayed too. So the session log page is dropped because we would merge it in the manager and worker's chat view"; "could non manager sessions have their own section so we don't need archive for them and they can be viewed since they are live ? I think that archived logged don't need a page in the app". Plan reviewed and approved by the user, with closed logs kept 7 days: .claude/epics/manager-sidebar/plan-chat-and-log-tabs.md, section B.

Build:
- A Chat / Log switch on every tab of the manager page, the manager's and each worker's. Log shows that session's log only, with its panes adapted to the page's width.
- Data source: the session's log folder, resolved by the main process from the manager key and the worker name (a Docker worker's is in its task worktree; otherwise the existing session paths and worktree pointer). The renderer never sends a path.
- Logs are untrusted like transcripts: follow no symbolic link, cap the size read, skip malformed lines. One tail at a time, only for the open log.
- "Other sessions" section in the sidebar: live sessions that are not already shown as a manager or in a live manager's tabs. A worker whose manager is closed is listed there. Source: herdr's live panes plus sessions with a fresh heartbeat, in the current and recent projects and their linked worktrees. With herdr unavailable it lists every session with a fresh heartbeat. Each opens read only, with chat and log.
- Closed sessions appear nowhere in the app. One that comes back after the computer slept appears again.
- Remove the session log page: its route, navigation link, worktree tab bar, session tabs, manual delete, the Clean up button, and the streams, channels and providers nothing uses any more. The top navigation reads the log context's connected state: remove that or give it another source. The clean-up at app start stays.
- Closed logs are kept 7 days, then deleted by the clean-up at app start, so the user can ask Claude to show or search one. This replaces both today's 24-hour idle rule and the deletion when a session ends for good. A kept folder must not look like a live session: check what reads task claims, the task list and the session name record against a folder whose session has ended, and release at the end whatever must not outlive the session.

## Acceptance criteria

- [ ] Every tab of the manager page has a Chat / Log switch, and Log shows only that session's log
- [ ] Tests resolve the right log folder for a Docker worker, for a project not in the recent list and for a linked worktree, and refuse a name that is not in the recorded state; no channel accepts a path from the renderer
- [ ] Tests cover a symbolic link, an oversized log and malformed lines; only the open log is tailed
- [ ] "Other sessions" lists each live session once, includes a worker whose manager is closed, leaves out managers and workers already shown, and works with herdr unavailable from fresh heartbeats alone
- [ ] An "Other sessions" entry opens a read-only chat and log
- [ ] A closed session appears nowhere in the app, and one whose heartbeat resumes appears again
- [ ] The session log page, its navigation link and everything only it used are gone from source, channels, the development stub and tests; nothing in the app links to it, and the top navigation still works
- [ ] A session's log folder stays after the session ends and is deleted at the first app start more than 7 days after its last activity; a live or resumed session's folder is never deleted (tests)
- [ ] A kept folder of an ended session holds no task claim, is not taken for a live session and does not give its name to another session (tests)
- [ ] Plugin libraries are regenerated, the plugin version is bumped and the parity test passes
- [ ] The log-view and managers-rail skills describe the switch, the section, the data sources and the 7-day rule, with no mention of the removed page
- [ ] The done report lists the hand checks for the user: switch between chat and log for the manager and for a Docker worker; a session started outside any epic shows under "Other sessions" and goes when closed; the log in wide and narrow windows

## Touched surfaces

- apps/maestro/src/renderer/src/routes/session-log.tsx, session-log-* components, log contexts, top-nav.tsx, managers-rail.tsx, managers-context
- apps/maestro/src/renderer/src/routes/manager.$key.tsx and the shared chat components (from the worker-tabs task)
- apps/maestro/src/core/session-log.ts, session-sweep.ts, worktree-tabs.ts, managers.ts
- apps/maestro/src/shared/ipc.ts, src/main/ipc.ts, src/preload, the renderer's dev stub
- the SessionEnd hook source under plugins/maestro/scripts and its core source
- plugins/maestro/scripts/lib (generated), plugins/maestro/.claude-plugin/plugin.json (version; whoever merges bumps)
- apps/maestro/test/core and test/renderer
- log-view and managers-rail skills

## Blocked by

- `442-the-manager-page-has-a-tab-for-each-ongoing-worker-showing-its-chat.md`
