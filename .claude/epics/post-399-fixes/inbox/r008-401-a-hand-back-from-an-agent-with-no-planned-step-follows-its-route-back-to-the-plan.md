# Report r008: 401-a-hand-back-from-an-agent-with-no-planned-step-follows-its-route-back-to-the-plan.md

- Task: 401-a-hand-back-from-an-agent-with-no-planned-step-follows-its-route-back-to-the-plan.md
- Written: 2026-12-25T18:44:09.499Z

# 401 hooks probe (contained, logged out)

Probe folder: /tmp/claude-501/probe-401-1798224143618/<variant>/ (home = fresh HOME, proj = scratch cwd and CLAUDE_PROJECT_DIR).
Command per variant, from proj: env -u <token and session vars> HOME=<home> CLAUDE_PROJECT_DIR=<proj> timeout 30 claude -p "say hi" --debug-file <dir>/debug.log [--settings <json>]
Removed from env: CLAUDE_CODE_MESSAGING_TOKEN, CLAUDE_CODE_MESSAGING_SOCKET, CLAUDE_CODE_SESSION_ID, CLAUDE_CODE_CHILD_NOTES_DIR, CLAUDE_CODE_CHILD_SESSION, CLAUDECODE, CLAUDE_PID, MAESTRO_HERDR_STATE_FILE (plus ANTHROPIC_API_KEY, ANTHROPIC_AUTH_TOKEN, CLAUDE_CODE_OAUTH_TOKEN if present). No token printed.
The --settings copy is the launch's inline settings with the herdr-state command swapped for a marker writer (echo <event> >> <dir>/marker.txt), because the managed env would point the real herdr hook at the real state file.
Every run ended "Not logged in" (exit 1) after SessionStart and UserPromptSubmit had run.

## Result: the managed hooks load and run in every variant

| Variant (one change from A) | Managed hooks ran (debug "Hooks: ... finished") | --settings marker |
| --- | --- | --- |
| A baseline (inline settings, code-mode env, starter env as inherited) | SessionStart: session-heartbeat, session-name; UserPromptSubmit: session-name, next-action | SessionStart, UserPromptSubmit, SessionEnd |
| B without CLAUDE_CODE_EXPERIMENTAL_CODE_MODE | same | same |
| C without CLAUDE_CODE_STARTER_READS_FOLDER_SETTINGS | same | same |
| D without the inline --settings | same | none (no file) |
| E marker-only --settings (no sandbox, dirs, statusLine) | same | same |
| F code mode asked via --settings env | same; code mode still off ("couldn't read your organization's settings or policy") | same |
| G as F plus a copy of .claude/maestro.json in the scratch folder | same; the heartbeat wrote heartbeat, heartbeat.pid and log.jsonl (session_end) under proj/.claude/maestro_sessions/<id>/ | same |

Sources seen: managed (/etc/claude-code/managed-settings.json, scripts in main's .claude/scripts) and --settings. Plugin hooks: none, because the fresh HOME has no plugin installed ("Registered 0 hooks from 8 plugins" are the built-in modules). Project: none, the scratch folder has no settings.
Smallest reproduction of "managed hooks run": variant D, claude -p with no --settings at all.
G left one heartbeat child (pid 30412, started by my probe); I stopped it. No other process was touched.

## My own session, for contrast (proven)
- The worktree's session folder has only two phase lines (18:09:53) and session.json; no heartbeat file, though the same heartbeat script writes one in G.
- My transcript has no hook attachment entry at all (no hook output, no additional context), only the usual attachments.
- The --settings herdr-state hook did run (state file updated 18:21:41).
So in the real session the --settings hooks run and the managed ones show no effect; in the probe both run.

## CLAUDE_CODE_STARTER_READS_FOLDER_SETTINGS
Not in the container env (pid 1, pid 7), not in managed env, /etc, /usr/local/lib/maestro or shell rc files. It shows only as =0 in shells Claude Code spawns for me, so Claude Code sets it for its child shells (guess as to why). Removing it (C) changes nothing.

## What still differs from the real session (not tested)
1. Interactive mode: the probe uses -p; the real session is interactive with a /maestro first prompt.
2. Code Mode: cannot be turned on logged out (F, G), so a Code-Mode session was never probed. The real session runs in Code Mode.
3. Real HOME with the maestro plugin enabled (plugin hooks plus MAESTRO_WORKER_HOOKS=project deferral) and folder trust in the real ~/.claude.json, which I may not read.
4. Timing: managed-settings.json mtime 18:09:51.82; pid 1 and 7 start time computed from /proc as 18:11:58, after the first log line (18:09:53). That clock reading is inconsistent, so I don't trust it; whether claude started before the managed file was complete is unproven.

## Proven vs guessed
- Proven: this Claude Code build loads and runs the managed Maestro hooks in a logged-out -p session from a fresh folder, with or without code-mode env, starter env or inline settings.
- Proven: in the real session the managed hooks left no trace while the --settings hooks ran.
- Guessed: the cause is in what the probe could not reproduce, most likely Code Mode or interactive start (1, 2), less likely plugin/trust (3) or a start-up race with managed-settings.json (4).
- Next step that would decide it needs a logged-in interactive run: the same scratch folder and debug file, interactive, Code Mode on, then without it. That needs the login, so it is the user's to run.
