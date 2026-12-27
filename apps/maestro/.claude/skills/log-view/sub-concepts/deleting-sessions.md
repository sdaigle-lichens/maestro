# Deleting stale session directories (`068`)

A session that ends without SessionEnd leaves its directory, and a tab, forever. Two paths in
`src/core/session-sweep.ts` remove it, sharing one rule: **delete only on positive evidence of
abandonment; ambiguous = live.**

| Path | Trigger | Idle cap |
| --- | --- | --- |
| `sweepStaleSessions(roots)` | app start (`registerIpc`) and the Clean up sessions button (`sessions:clean`, resolves to the removed count; 0 is normal) | **24h** (`SESSION_SWEEP_IDLE_CAP_MS`): deleting destroys the `session.json` of a session possibly parked for hours on human review |
| `deleteSession(roots, root, id)` / `listDeletableSessions(roots)` | the tab ✕ (`sessions:delete`, `sessions:deletable`) | **15 min** (`SESSION_DELETE_IDLE_CAP_MS` = `CLAIM_IDLE_CAP_MS`): an explicit user action |

- **Confirm before deleting a non-ended tab.** The 15-minute rule cannot tell a crash from a session
  parked on a long review, so `handleDelete` (`routes/session-log.tsx`) shows a `window.confirm` unless
  the tab's status is `ended`. A `not-found` result just drops the tab (`dismiss`).
- **Liveness = last activity**: the newest mtime of the directory and its direct children (`log.jsonl`,
  `session.json`, `tasks.json`, and since `141` `heartbeat`). Task claims need no extra check: a live
  claim has a `heartbeat` within 3 min or, without one, a log within 15 min, inside both windows. So an
  open session waiting on the user is never deletable or swept.
- **Never deleted**: an invalid session id, a symlink (never followed), the caller's own
  `CLAUDE_CODE_SESSION_ID`, any stat/readdir error, a future mtime (clock skew), a fresh empty
  directory. `deleteSession` also refuses roots outside `allowedProjectRoots()`; its reasons are
  `invalid | not-found | running | own-session | failed`.
- Only session directories are swept; legacy flat files and `.gitignore` in `maestro_sessions/` stay.
- **After a removal main calls `retargetTails()`** (`logReset` + fresh `init` burst), so the session has
  **no tab at all**. Without it `tailSessionLogs` reports the vanished directory as an `end` and leaves a
  greyed tab.
- **`dedupeProjectRoots`** (`core/session-log.ts`) collapses roots with the same real path (trailing
  slash, symlink, current project also in recents). `allowedProjectRoots()` and `tailSessionLogs` both
  use it; without it one session directory shows as two tabs.
