# Retention, not deletion (`443`)

Nothing in the app deletes a session's log on request. Folders leave in one way only: the app-start clean-up.

| Step | Rule |
| --- | --- |
| Final `SessionEnd` | Keeps the folder; writes `ended.json`, releases claims, drops `run_id` (`session-end.ts`) |
| Resumable `SessionEnd` | Keeps the folder, logs one `session_end` line (`session-end-reasons.md`) |
| App start | `sweepStaleSessions` (`core/session-sweep.ts`) deletes a folder whose last activity (newest mtime among it and its direct files) is older than `SESSION_SWEEP_IDLE_CAP_MS`, 7 days |
| Liveness guard | A folder is never deleted while live: a fresh heartbeat, or a running watcher for a session not marked ended, or the calling process's own session |

- **Trap.** A session resumed after more than 7 days of quiet is deleted at the next app start, so its Log tab goes `gone`.
- **Trap.** `dedupeProjectRoots` (`core/session-log.ts`) still collapses roots with the same real path before the sweep runs.
