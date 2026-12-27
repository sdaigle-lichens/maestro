# The sandbox allow-list and the printed commands

`plugins/maestro/scripts/maestro-sandbox-allow.cjs` is **not part of the install**. The `maestro-install`
(step 5) and `maestro-update` (step 1, before the installer, since its versioned `excludedCommands` entry
goes stale on a plugin update) skills dry-run it; `maestro-uninstall` `--remove`s. It writes only
`.claude/settings.local.json`, and only when the **user** runs the printed `applyCommand`, never the
session. Its header documents every flag and JSON field.

## Exclusions run the protected plugin copy (`289`)

- `protectedPluginCopy` (`protected-plugin.ts`) reads the installed-plugins record under
  `CLAUDE_CONFIG_DIR` (else `~/.claude`), takes the one that applies ([hook delivery](hook-delivery.md)),
  and refuses a copy that lies in or contains a session-writable root. The roots come from
  `sandboxWritableRoots`, the one list it shares with `sessionWritableRoots`.
- Print a command with `maestro-sandbox-allow.cjs --print <id>` (or `maestro-task-status.cjs excluded
  <id>`). Related JSON: `needBang`, `excludedWhy`, `staleEntries`, `staleWorktrees`.
- `EXCLUDED_IDS` are excluded. Of the merges only the Docker-worker one is; the host merge, rebase and
  switch-back (`HOST_ONLY_IDS`) and `uninstall` (`USER_RUN_IDS`) are only printed, with `!`.
- `report-reconcile` (`344`) is excluded because the global report store under `~/.claude` is hidden from
  the sandbox; its apply writes `.claude/reports/<id>.md` and `.claude/maestro.json`.
- Update and uninstall migrate the retired relative entries (`RETIRED_EXCLUDED`, `OURS_ABSOLUTE`).
- The three gates read `maestro.json` only through `gateProjectConfig` (`gate-project.ts`), which returns
  `{ config }` or `{ refused }`: a confirmed worktree reads main's file at the same relative path, and
  anything unconfirmable is refused.

**Version floor (`319`).** `PINNED_COMMANDS_MIN_VERSION` (`protected-plugin.ts`) is the oldest plugin that
runs every pinned command. A copy recorded below it counts as no protected copy, so the hooks are reported
unprotected and printed lines use the no-copy form. **Every new or changed pinned entry raises the floor**
(`updating-maestro`).

**The printed `!` line names the protected copy, never the script's own folder (`319`).** With a
`directory` marketplace pointing at this repo, `${CLAUDE_PLUGIN_ROOT}` is the sandbox-writable source
folder. `protectedScriptOr(projectDir, script, fallback)` falls back to the script's own path only when
there is no protected copy; `commandsProtected` / `commandsWhy` say which. So skills never build a `!` line
from `${CLAUDE_PLUGIN_ROOT}`: they run the printer and hand its line over verbatim, appending only trailing
flags. `maestro-stale-refs.cjs` single-quotes its re-check line (`shellWord`).

## The three opt-ins

All follow one pattern: plain `--apply` never adds one and leaves an earlier one alone, plain `--remove`
takes it too, `--remove --<opt-in>` takes only it. `--decline-<opt-in>` records a No, `--ask-<opt-in>`
ignores that record for one run, and `--apply --<opt-in>` clears it.

| Opt-in | Adds | Cost |
| --- | --- | --- |
| `--herdr` (`127`) | herdr's socket (`allowWrite`; `allowUnixSockets` unless `allowAllUnixSockets` is effectively `true`) and a herdr binary under `$HOME` (`allowRead`) | **A full sandbox escape**: `herdr pane run` runs any command outside the sandbox (`maestro-install/references/sandbox.md`) |
| `--user-settings` (`309`) | `allowRead` for `settings.json` and `settings.local.json` under `~/.claude` and `CLAUDE_CONFIG_DIR` | an `env` block in them becomes readable to every sandboxed command in the project, host workers included; the offer says so |
| `--claude-launcher` (`369`) | `allowRead` for the `claude` launcher on PATH (never its folder), only when under `$HOME` | read-only. The manager's `ready` needs it to run `claude --version` for the Docker image check, else the image state reads unknown. The launcher's symlink target gets no entry; `claudeLauncher.target` / `targetReadable` report it |

**Decline records** are `.claude/maestro-sandbox/<herdr|user-settings|claude-launcher>-decline.json` (the
directory has its own `*` `.gitignore`), keyed by a fingerprint of the entries the opt-in would add. While
it matches, `ask` is `false` and `declined` is `true`; a record for another set shows as `declineStale`.
The installer and a purge never touch that directory; deleting it is the reset.

**Reading the JSON:**

- `maestro-update` decides from `herdr.ask`; `maestro-install` from `herdr.present` alone, so an install
  still asks after a No. Neither uses `upToDate`, which a plugin update makes false.
- `herdr.present`: every herdr entry is already in settings (`~/...` and absolute count as one).
- `herdr.inUse`: any of `socketExists`, `herdrEnv` (`HERDR_ENV=1`) or `settingsEntries`. Use it instead of
  `command -v herdr`: the sandbox hides the binary, so a failed `command -v` is never "not installed".
  Say herdr is running but the sandbox can't see it, with the `--herdr` apply command.
- `herdr.unparseableSettings`: settings files that do not parse; `allowAllUnixSockets` reads as unset from
  them.
- `hiddenUserSettings`: files the sandbox hides (empty outside it, `null` when the rule could not run).
  While a hidden file could decide a setting, `sandboxEnabled`, `herdr.allowAllUnixSockets` and `herdr.ask`
  read `null` (unknown), never `false`.
