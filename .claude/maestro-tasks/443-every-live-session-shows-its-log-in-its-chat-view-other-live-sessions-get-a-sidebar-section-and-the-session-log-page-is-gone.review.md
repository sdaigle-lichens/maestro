# Direction brief: 443 (manager review, round 1)

## Goal
Each manager page tab (manager and workers) gets a Chat / Log switch. Live sessions not already shown get an "Other sessions" sidebar section, opening a read-only chat and log. The session log page is removed. Closed logs are kept 7 days.

## Deviations
- "Other sessions" entries open a new route, /session/$id, which shows the read-only chat and log.
- The plugin version was bumped in this task, to 0.16.187. The ticket says "whoever merges bumps".
- routeTree.gen.ts was edited by hand after the session-log route was removed and the new route was added.
- contracts.ts (~3,130 lines, shared types only) grew and was not split.

## Decisions
- The main process resolves the log folder from a ref (manager key + worker name, or a session id) against the recorded state. No channel takes a path.
- A final SessionEnd now keeps the folder, marks it ended and releases its task claims. The clean-up at app start deletes the folder after 7 days with no activity. This replaces the 24h idle rule and the deletion at session end.
- One log tail per window, only for the open log.

## Touches
- Core: session-log.ts, session-end.ts, live-sessions.ts (new), session sweep, managers.
- Main: session-logs.ts (new), ipc.ts. Shared ipc and preload.
- Plugin: the SessionEnd hook source, regenerated libs, plugin.json.
- Renderer: manager.$key.tsx tabs, session.$id.tsx, session-log-panel, chat-log-switch, the other-sessions, log-tail and chat-log-view utils, and top-nav.
- Removed: the session-log route and contexts, clean-sessions-button, and the nav link.

## Sibling impact
- Builds on 442 (the worker tabs).
- The project's copies of the plugin scripts in .claude/scripts need `pnpm refresh:runtime` on the host for the parity test.

## Questions
- An open Log tab on an "Other sessions" entry keeps showing that log after its session ends. The page hides the entry within about 7 seconds, once the session leaves the list. Is that acceptable?
- Is it acceptable to keep the version bump in this task rather than at the merge?
