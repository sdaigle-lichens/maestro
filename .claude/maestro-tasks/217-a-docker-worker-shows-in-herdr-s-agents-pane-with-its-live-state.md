# A Docker worker shows in herdr's agents pane with its live state

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

A containerized (Docker) Maestro worker appears in herdr's agents pane as a Claude agent with its live state (idle, working, blocked), the way a host worker does, so the user sees at a glance which Docker worker needs them. Today herdr sees only the launcher (`node ... maestro-worker-runtime.cjs run`) and `docker run` in the worker's pane: `claude` runs inside the container under the Docker daemon, the image has no herdr integration hooks, and the container has no herdr socket. The container must keep having no herdr socket and no herdr binary.

The relay: hooks inside the container (added through the worker's image or its launch settings, covering at least prompt submit, tool use, permission/notification prompts, stop and session end) write the worker's current state to a small state file in a folder the host already mounts for that worker (for example the worker's kept-conversation folder under the host's maestro worker cache). The launcher, which runs on the host in the worker's herdr pane and inherits that pane's herdr environment, watches that file while the worker runs and relays each change to herdr with `herdr pane report-agent <its own pane> --source <a maestro source id> --agent claude --state idle|working|blocked`, and releases the agent (`herdr pane release-agent`) when the worker exits, crashes or is stopped. Blocked covers what Claude Code itself reports as waiting on the user (a permission prompt, an `AskUserQuestion`, which is how a human review in the worker's own pane asks). A wait for the manager's answer is reported as idle: the user does not need to act on it, so no Maestro-specific state is written. Optionally pass `report-agent`'s resume command (`maestro-worker-runtime.cjs run --resume ...`) so herdr can restart the worker after a herdr restart; skip it if it complicates the relay. When herdr is not installed or the launcher is not running inside a herdr pane, the relay does nothing and the launch is unchanged. A resumed worker (`run --resume`) relays the same way.

Verified: the launcher currently runs `docker run` with a blocking `spawnSync` and inherited stdio, so it cannot watch anything while the worker runs; the relay needs the worker started without blocking the launcher (or a separate watcher process the launcher owns and stops), while keeping the worker's interactive terminal, its exit code and Ctrl+C behaviour exactly as today. Verified by the manager on the host (2026-12-04): `herdr pane report-agent [--source <id>] --agent <label> --state <idle|working|blocked|unknown> <pane id> [-- <resume command>]` takes an explicit pane id, so any process (the launcher included) can call it; `release-agent` takes the same source, agent and pane. Still assumed, unverified: that a pane reported this way is then listed in herdr's agents pane; the done report's host steps check it first.

Also: a plugin version bump (patch), regenerated plugin libs and their `.claude/scripts` mirrors, the image layout/input change that makes existing worker images rebuild, tests for the state-file writing and the relay (with a stub `herdr` on PATH), and documentation of the relay in the maestro-manager skill (the manager and user can rely on herdr's sidebar for Docker workers too) and in the maestro-architecture skill. A real herdr plus Docker is not available inside a worker container: the done report gives the user exact host steps to check it live.

## Acceptance criteria

- [ ] A Docker worker launched from a herdr pane appears in herdr's agents pane as a Claude agent, and its state follows the worker: working during a turn, idle when it waits for input, blocked on a permission prompt or a question to the user, idle while it waits for the manager
- [ ] When the worker exits, crashes or is stopped, the pane is released and no stale agent entry remains
- [ ] A resumed worker (`run --resume`) is tracked the same way
- [ ] Outside herdr, or with no herdr on PATH, the launch behaves exactly as before and prints nothing new beyond at most one informational line
- [ ] The container still gets no herdr socket, no herdr binary and no new host access beyond the already-mounted worker folder
- [ ] The worker's terminal stays fully interactive and the launcher still exits with the worker's exit code; Ctrl+C reaches the worker as before
- [ ] Tests cover the state transitions written by the in-container hooks and the launcher's relay calls (stub herdr), and the full suite is green
- [ ] The plugin version is bumped (patch), the libs are regenerated and parity passes; maestro-manager and maestro-architecture skills describe the relay
- [ ] The done report gives exact host steps to verify the agents-pane tracking live with real herdr and Docker

## Touched surfaces

- apps/maestro/src/core/worker-runtime.ts and plugin-entries/maestro-worker-runtime.ts (launch args, mounts, image inputs/layout)
- plugins/maestro/scripts/maestro-worker-runtime.cjs (launcher: non-blocking worker start, herdr relay)
- worker image template and in-container hook settings
- plugins/maestro/scripts/lib/*.cjs (generated), .claude/scripts mirrors
- plugins/maestro/.claude-plugin/plugin.json (version)
- plugins/maestro/skills/maestro-manager/SKILL.md, .claude/skills/maestro-architecture
- same launcher, image layout and version as 216: blocked by 216; version and libs overlap 213 and multi-epic-coordination 212, whoever merges second rebases and rebuilds

## Manager direction

- Revised after the manager's ticket review (2026-12-04, user-agreed): the Maestro-specific blocked state for an approval wait is dropped (Claude Code's own states cover a question to the user; a manager wait needs no user action), and the herdr CLI shape is recorded as checked.

## Blocked by

- `216-a-docker-worker-runs-the-project-s-full-verification-inside-its-container.md`
