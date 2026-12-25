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

Not covered: the same command in the managed file and in `--settings`; a settings file changed while a session is
running; `allowManagedHooksOnly`; `claudeMdExcludes` through `--settings`; a logged-in session with remote settings;
the Linux worker image.
