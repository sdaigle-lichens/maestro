# Herdr relay for Docker workers (`217`)

A Docker worker's `claude` runs under the Docker daemon, so herdr sees only the launcher and `docker run`
in the worker's pane. The relay makes the worker itself an agent in herdr's agents pane, with its live state.

Code: `apps/maestro/src/core/worker-herdr-relay.ts` (state map, state file, relay; `fs`/`path` only), wired in
`worker-runtime.ts` (hook settings, env var, image input) and `plugins/maestro/scripts/maestro-worker-runtime.cjs`
(the launcher).

## Two halves, one file

| Half | Where | What it does |
| --- | --- | --- |
| In-container hooks | the container; `herdrHookSettings()` inside the `--settings` override from `containerSettingsOverride`, script `/usr/local/lib/maestro/herdr-state.cjs` copied in by the image | maps the hook event to a state and writes `{state, seq, at}` to `$MAESTRO_HERDR_STATE_FILE` |
| Launcher relay | the host, in the worker's herdr pane | polls the file about every 300 ms and calls herdr |

The state file is `maestro-herdr-state` in the worker's kept-conversation folder, which is already mounted.
`workerRunArgs` sets `MAESTRO_HERDR_STATE_FILE` only when that folder is among the mounts. Each write goes
through a temp file and a rename, so the reader never sees half a file. `seq` rises on every write.

## Event to state

| Claude hook event | State |
| --- | --- |
| `SessionStart`, `Stop` | `idle` |
| `UserPromptSubmit`, `PostToolUse` | `working` |
| `PreToolUse` | `working`, or `blocked` for `AskUserQuestion` |
| `Notification` `permission_prompt`, `elicitation_dialog` | `blocked` |
| `Notification` `idle_prompt` | `idle` |
| `SessionEnd` | `released` |

Waiting for the manager writes nothing Maestro-specific, so it shows as `idle`. A human review asks through
`AskUserQuestion`, so it shows as `blocked`.

## Relay calls

- A state change: `herdr pane report-agent <pane> --source maestro-worker-<name> --agent claude --state <state>`,
  plus `-- <resume command>` when there is one. The pane is `--pane`, else `HERDR_PANE_ID`.
- `released`, or the launcher stopping (exit, crash, Ctrl+C): `herdr pane release-agent` with the same source
  and agent, only when something was reported.
- A no-op when there is no pane, the pane id or source has characters outside a safe set, or no `herdr` is on
  `PATH`. The launch is then unchanged and prints nothing new.

Not checked against a live herdr: that the reported pane then appears in the agents pane. The argument order
is the one the task record gives.

## Closing the pane (`280`)

- The manager closes a merged Docker worker's recorded pane with `maestro-epic.cjs close-worker` (`herdrPaneCloser`:
  `herdr pane close <w<n>:p<n>>`), then runs `finish-worker` and `prune`. Host workers are never closed.
- Checked on herdr 0.9.5: closing a tab's only pane closes the tab; a second close of the
  same pane fails with `pane_not_found`, exit 1. A closed pane id is not reused.
- Not confirmed: what the running container does when its pane closes. It is watched on the first real use.

## The manager's resume command (`394`)

`manager-herdr-resume.ts` (in `maestro-epic`) gives herdr a recorded manager's resume command with the channel flag, so a
herdr restore after a reboot keeps `--dangerously-load-development-channels`. `maestro-session-name.js` plans an attempt at
SessionStart and each UserPromptSubmit and runs the two calls in a detached child of itself (`--herdr-resume`):
`pane report-agent <pane> --source maestro-manager --agent claude --state unknown --agent-session-id <id>`, then the same
with `-- claude --resume <id> <flag> plugin:maestro@<mp>`. herdr accepts the command only from a reporter holding the pane,
and refuses it before it has detected claude (`resume_not_accepted`), so a refusal is retried at later prompts, at most
`HERDR_RESUME_MAX_ATTEMPTS` per start (record: `maestro_sessions/<id>/herdr-resume.json`). Success is exit 0 of the second
call; `pane get` never shows the command. Nothing is sent with `manager_channels` off or for a session that is not a
recorded manager. Nothing is released on exit (a release drops the command), so a stored command can outlive its manager.
Caveat: Claude Code's channels confirmation dialog still shows after each restore; the user must confirm it in the restored pane.
Not run: a live herdr restore (the user's check, `notes/394-herdr-restart-channel-flag.md`).

## Seams

| Seam | Why |
| --- | --- |
| State file in the kept-conversation folder | The only channel across the container boundary. No herdr socket, no binary, no new mount. |
| Injected runner (`HerdrRunner`) | The relay takes `run(args)`. The CLI supplies a `spawnSync` with a 5 s timeout; tests inject a stub. Argv only, never a shell. |
| Async `docker run` in the launcher | `spawn` with stdio inherited, as before, so the poll timer runs while the worker runs. The exit code and Ctrl+C reach the worker as before. |
| Image layout 11 | `herdr-state.cjs` is a new `COPY` in the Dockerfile and a build-context file. `layout` in `imageTagInputs` went from 10 to 11, so existing images rebuild. |
| Plugin bundle | `startHerdrRelay`, `hookStateFor` and `herdrStateScript` come through `maestro-worker-runtime`, and the launcher calls them as `rt.<name>`. The container script is generated text, so it needs no lib at runtime. |

## Traps

- A denied permission prompt fires no `PostToolUse`, so the state stays `blocked` until the next hook event.
- A `SIGKILL` of the launcher cannot release the agent. The relay cannot run after the process is gone.
- A failed `report-agent` or `release-agent` call is ignored, and the relay never retries it.
- A relay failure never fails the launch or skips cleanup: the stale-state removal, the relay start and `relay.stop()` are each guarded by a try/catch in the launcher.
- A pane id or source outside the safe set turns the relay off silently, with no message.
- Each herdr call is synchronous with a 5 s timeout inside the poll. A hung herdr delays the poll, not the `docker` child.
