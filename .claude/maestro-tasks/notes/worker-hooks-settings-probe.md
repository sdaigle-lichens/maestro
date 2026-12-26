# Probe: hooks passed with `--settings` against `disableAllHooks` (2026-12-25)

Host macOS, Claude Code `claude -p "say hi"`, logged out, fresh `HOME` and scratch project per variant, no managed
settings source. Each variant registers a marker hook on SessionStart and UserPromptSubmit, once in the project's
`settings.json` and once in `--settings`. A hook that runs on both events leaves two marks.

| `disableAllHooks: true` in | `--settings` says | `--settings` hooks | Project hooks |
| --- | --- | --- | --- |
| nowhere | nothing | ran | ran |
| project `settings.json` | nothing | **did not run** | did not run |
| project `settings.json` | `false` | ran | ran |
| project `settings.local.json` | `false` | ran | ran |
| user `settings.json` | `false` | ran | ran |
| all three | `false` | ran | ran |

The same command string registered in the project file and in `--settings` ran once per event, not twice.

So the explicit `disableAllHooks: false` is what keeps the hooks on; without it a worker can switch them off.

Not covered here: the same command in the managed file and in `--settings`; a settings file changed while a session is
running; `allowManagedHooksOnly`; `claudeMdExcludes` through `--settings`; a logged-in session with remote settings;
the Linux worker image. The second round below covers some of these.

## Second round (task 406, 2026-12-25)

Host macOS, Claude Code 2.1.358, `claude -p` with stream-json input, one session of up to two turns per variant, fresh
`HOME` and scratch project, environment built from scratch. Not logged out in the strict sense: `ANTHROPIC_BASE_URL`
points at a mock API on 127.0.0.1 and the API key is a dummy, so that real tool calls run. No managed or remote source.

**`disableAllHooks: true` written while the session runs** (to the project, local and user settings files at once):

| Written by | `--settings` says | `--settings` hooks afterwards |
| --- | --- | --- |
| another process, between two turns | `false` | still ran |
| the session's own Bash call | `false` | still ran (next PreToolUse, next UserPromptSubmit) |
| another process, between two turns | nothing | **stopped** |
| the session's own Bash call | nothing | **stopped** |

The last two rows show that a running session picks the change up, so the first two are not a missed reload.

**Other facts**

- `claudeMdExcludes` in `--settings` is honored: the excluded rule file's text was absent from the API requests, and
  present in the control without the key.
- A tool call's command saw its own PreToolUse mark already written, so that hook finishes before the command starts.
  Shown for the Bash tool only, not for Code Mode's REPL.
- The same command in the project file and in `--settings` ran once for PreToolUse too.
- PostToolUse was not observed. The build sandbox refuses Claude Code's own `/tmp/claude-*-cwd` file, so every Bash
  call ran its command and then ended as a failed call. A skill's injected command failed for the same reason.

### In the Linux worker image (run by the user)

Claude Code 2.1.358, same method, plus a real `/etc/claude-code/managed-settings.json`. Every variant exited 0 with no
failed tool call and nothing on stderr.

| Variant | Result |
| --- | --- |
| hooks in the managed file only (control) | SessionStart, UserPromptSubmit, PreToolUse, PostToolUse ran once each |
| the **same command** in the managed file and in `--settings` | each event ran **once** |
| different commands in the two | both ran, for every event |
| `disableAllHooks: true` written mid-session, `--settings` says `false` | hooks kept running, PostToolUse included |
| the same, `--settings` says nothing | hooks stopped |
| `claudeMdExcludes` in `--settings` | honored |
| a Bash command looking for its own PreToolUse mark | found it |

**Decision: register in both places, with identical command strings.** The third row shows that the two sources merge,
so the "once" in the second row is de-duplication by command string. A command that differs by one character between
the two files runs twice.

**Process chains.** From a hook (`node`, `sh -c`), a skill's injected command (`node`, `bash -c`) and a Bash call, the
first ancestor that is not a shell was the same claude process (same pid, same start time). `boot_id` and pid 1's start
time were readable in all three. The start mark therefore records claude's pid and start time, pid 1's start time and
`boot_id`. `boot_id` belongs to the kernel, so two containers on one Docker VM share it: the two start times are what
tell a relaunched container apart.

Not covered: an interactive session; a logged-in session with real remote settings (the check in the rollout);
`allowManagedHooksOnly` sent by an organization; Code Mode's REPL call.
