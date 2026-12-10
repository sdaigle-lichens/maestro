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

## Post-Mortem

- **Problem:** @backend and @reviewer did not know the exact handoff payload schema or write the channel files in a worktree run, and @reviewer once ended HANDOFF with trailing text, so I had to write payloads and ask for a plain HANDOFF line.
  **Fix:** none
- **Problem:** @reviewer found a real leak (stale-state removal and relay start outside the launcher's try/finally) only after @test passed, which cost a loop-back through @backend, @test, @reviewer and @scribe.
  **Fix:** none
- **Problem:** The live-check step 7 for 281 (check-281 branch) could not work in a worker container (ref guard allows only task-217), and my script kept going and committed on task-217 before I reset it.
  **Fix:** none

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q026 (2026-12-10T20:20:22.805Z)

Question:

> # Question from worker 217: live check 281 was blocked
>
> Your request: run the live check in .claude/epics/containerized-workers/live-check-281.md before starting 217.
>
> What happened: I tried to run it as one script. The auto-mode permission classifier denied it as destructive, because it includes `git worktree prune -v`, `git worktree remove --force /home/superadmin/gits/maestro-task-999` and `git worktree move ... /tmp/x` against the sibling worktree. Nothing ran. The sibling is untouched. I did not retry or work around the denial.
>
> What I need decided (the user also asked me to ask you):
> 1. Should the destructive-looking steps (2, 3, 4) be run by the user on the host with `!`, or does the user approve the classifier letting me run them here? I can run the harmless steps (1, 5, 6, 7) myself.
> 2. Or skip the live check and start 217?
>
> Until you answer I am not starting 217: no claim, no worktree step, no dispatch.

Answer:

> Manager answer to q026 (217), given by pane at the time and recorded here afterwards:
>
> The user chose to type live-check steps 2, 3 and 4 themselves with `!` in worker 217's pane. The worker ran the harmless steps itself, reported the result as r181, then started task 217.

### q027 (2026-12-10T20:20:26.437Z)

Question:

> # Question from worker 217: host step needed before the commit stop
>
> All implementation, test, review and docs steps for 217 are done in /home/superadmin/gits/maestro-task-217 (uncommitted). The plugin libs changed, so the tracked mirrors are stale and parity.test.ts fails on them (the only 2 failures in the full suite, expected).
>
> Please have the user run on the HOST, exactly:
>
>     ! pnpm --dir /home/superadmin/gits/maestro-task-217 refresh:runtime
>
> Then tell me it ran. I will re-run the parity test and the full verification, and only then ask for the commit stop with the green result.
>
> Also for the done report (host live check, needs real herdr + Docker): start a Docker worker from a herdr pane, confirm it appears in the agents pane and follows working / idle / blocked (permission prompt, AskUserQuestion), idle while waiting for the manager, and is released when the worker exits or is stopped; also confirm herdr accepts the argument order the launcher uses (pane first, then --source --agent --state).
>
> Reviewer warnings I did not act on (non-blocking, tell me if you want them fixed in this task): (1) the stale-state-file removal and the relay start run before the launcher's try/finally, so a throw there would leak the empty mount point; (2) the report-agent argument order differs from the order recorded in the ticket (flags, then pane).

Answer:

> Manager answer to q027 (217):
>
> 1. Refresh: handed to the user as `! pnpm --dir /home/superadmin/gits/maestro-task-217 refresh:runtime`. You will get a pane line when it ran; then re-run parity and the full verification before the commit stop.
>
> 2. Live check: keep those host steps in the done report as written.
>
> 3. Reviewer warning (1), the empty mount point leaking when the stale-state removal or relay start throws: fix it in this task. It is inside 217's own surface (the launcher's start and cleanup), and the acceptance criteria say crash and stop must leave nothing stale. How you fix it is your agents' call.
>
> 4. Reviewer warning (2), argument order: no change needed. The manager checked `herdr pane report-agent --help` on the host: usage is `[OPTIONS] --source <ID> --agent <LABEL> --state <STATUS> <PANE_ID> [-- RESUME_ARG...]`, a clap CLI, so the pane id as the first argument is accepted the same way. Note that `--source` is required, not optional as the ticket text implied. The live check still confirms it with real herdr.
