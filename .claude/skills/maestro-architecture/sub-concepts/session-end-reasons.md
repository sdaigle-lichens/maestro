# SessionEnd reasons and what cleanup keeps (`077`)

`SessionEnd` fires for a stop that will be resumed under the **same session id** and for a final end
alike; the payload's `reason` tells them apart. Deleting the directory on a resumable one would lose
`session.json`, the log history and the task claim's liveness (`isSessionLive` needs the directory).

## The rule — defined once

`endSessionState(claudeDir, sessionId, reason)` in `apps/maestro/src/core/session-paths.ts`, shipped
through `lib/maestro-session.cjs`. Both `maestro-session-cleanup.cjs` and `maestro-session-cleanup.sh`
call it (the .sh passes `reason` through verbatim from python3-parsed JSON), so they cannot disagree.

| `reason` | Treated as | Why |
| --- | --- | --- |
| `prompt_input_exit` | resumable — keep | observed: `/exit` in an interactive session |
| `other` | resumable — keep | observed: `claude -p` finishing; SIGTERM / SIGINT kill |
| `resume` | resumable — keep | documented value (`/resume` switching away); NOT observed |
| `clear` | final — keep 7 days, marked ended (`443`) | observed: `/clear` ends the old id and starts a new one |
| `logout`, `bypass_permissions_disabled` | final — keep 7 days, marked ended (`443`) | documented values; not observed |
| anything else, or no `reason` | final — keep 7 days, marked ended (`443`) | allow-list on purpose: an unknown value must not start leaking directories, and an older Claude Code sends none |

A final end keeps that session's directory for 7 days, writes the `ended.json` marker into it, releases its
task claims, drops its `run_id` and removes the legacy flat files (`443`); a resumable end removes nothing
(the legacy files stay too). The app-start sweep deletes the folder 7 days after its last activity, either kind. Channels are swept either way, differently: `channels.md`. A finished task's folder is cleaned on any reason (`416`), since a resumable end alone would keep it.

## What a resumable end writes (`159`)

One `session_end` line is appended to the session's `log.jsonl`, by `endSessionState`'s resumable
branch, and only when the session directory exists (nothing is created):

```json
{"ts":"…","origin":"main_session","kind":"session_end","reason":"prompt_input_exit","log":"session end (prompt_input_exit, resumable)"}
```

- A final end writes no log line: it marks the folder ended (`ended.json`) and keeps it for the 7-day sweep (`443`).
- The line is how a resumed session knows a restart happened. `restoreInterruptedDeliveries` restores
  nothing without one, and uses its `ts` as the cut-off for every guard. See `channels.md`.

## How it was observed (Claude Code 2.1.286)

A throwaway project with one `SessionEnd` hook that appended its stdin to a file, driven with
`claude -p` and with interactive `claude` under a pty. A `--resume` kept the same `session_id` in every
case. A Ctrl+C double-press in a real terminal also gives `prompt_input_exit`.

The consequence of `other` being resumable: a `-p` run or a kill is kept, so a session that never
comes back leaves a directory behind. `sweepStaleSessions` (`068`, `session-sweep.ts`, 7-day idle cap since `443`) reaps those. A claim on one frees within about a minute: the
`141` heartbeat watcher zeroes the session's `heartbeat` once `claude` exits (3 min at most if the
watcher was killed; only a runtime without the heartbeat waits out `CLAIM_IDLE_CAP_MS`, 15 min).
See `task-queue` claims.

## Gotcha for anyone re-observing

A `claude` launched from inside another Claude session inherits `CLAUDE_CODE_CHILD_SESSION` and says
"Transcript saving is off"; the hooks still fire, but `--resume` of such a session has no transcript
to resume. Unset it when reproducing.
