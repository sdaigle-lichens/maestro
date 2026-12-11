# A Docker worker reaches the project's compose services, which maestro starts for it as per-worker sidecars set in worker_services

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Motivation: acces-portail-email's tests need PostgreSQL, which its justfile starts with `docker compose up`; a Docker worker has no docker socket (on purpose), so today the worker must ask the user every time. The user chose to have maestro own the project's services for its workers, so maestro is self-contained about the project's setup, over a host setup command.

Add an optional `worker_services` setting in .claude/maestro.json: a list of service names from the project's compose file in the host's main checkout. The sole reader refuses, naming the setting, a malformed value and a name that is not a service of that compose file (read through `docker compose config`). Before the worker's `docker run`, the launcher, on the host, starts those services as a compose project of its own for this worker and waits until they are healthy. Design points:

- The compose file always comes from the main checkout, never the task worktree: a worker can edit files on its branch, and a compose file the host runs can add host bind mounts or privileged mode. Consequence, said in the launcher output and the docs: services use the main checkout's compose file and the files it mounts, so a branch that changes service setup is tested against main's version until it lands (or test it on the host).
- The compose project name is per worker and normalised deterministically to compose's allowed characters (lowercase letters, digits, `-` and `_`), so start, stop, restart, removal and prune always find it again; worker and project names may contain capitals and dots today.
- Maestro generates an override file that removes the services' published ports (assumed, unverified: `ports: !reset []` needs compose 2.24 or later; confirm it, or find another way and record it), declares a maestro-owned network, and attaches each listed service to it with its service name as alias. The worker container joins that network, so it reaches each service by name on its standard port whatever networks the compose file declares. A listed service that sets `container_name` is refused, naming it (it cannot run under two projects at once).
- The worker gets `MAESTRO_WORKER_SERVICES` (the listed names), so a project's recipes can skip their own `docker compose up` and use the service host name. The docs give that justfile pattern, using acces-portail-email's test recipe as the example; changing that project is a hand-off.
- Lifecycle: services start (or start again) at every launch and resume; when the worker container exits normally the launcher stops them, keeping their data; `finish-worker` removes the worker's service project with its volumes, even when it keeps a worktree that has changes; `prune` removes service projects whose worker is no longer recorded, stopping them if they still run. A closed herdr pane or a killed launcher skips the stop, so finish-worker and prune are the guaranteed clean-ups; record in the docs how this order relates to task 280's tab close at finish.
- Failures refuse the launch with a `maestro worker:` message naming the cause and stop whatever was started: docker compose v2 missing, an unknown service, a `container_name` service, a service that never becomes healthy.

The /maestro page shows and edits worker_services in the Docker worker section, through the existing config model and IPC. Includes code in the core worker runtime and the hand-written launcher, the epic script's finish-worker and the prune command, the config model and the page, tests (compose command lines and the override from an injected command runner; no real docker in unit tests), docs (the Docker-worker user docs, maestro-architecture, the config-model skill), regenerated libs, refreshed mirrors (or the host `! pnpm refresh:runtime` hand-off), the parity test and a patch bump of the maestro plugin version. A host-exec channel and the docker socket in the worker are explicitly out of scope.

## Acceptance criteria

- [ ] worker_services is validated against the main checkout's compose file: a malformed value, an unknown service and a service with container_name are refused with a message naming the setting and the service (tests)
- [ ] Before docker run the launcher starts the listed services under a per-worker, normalised compose project name, from the main checkout's compose file plus a generated override, and waits for health (tests on the command lines from an injected runner)
- [ ] The generated override removes published ports, declares a maestro-owned network and attaches each listed service with its name as alias; the worker container joins that network and gets MAESTRO_WORKER_SERVICES (tests, including a compose file that declares its own named network)
- [ ] The compose-version assumption behind the port removal is confirmed, or a working alternative is used, and the done report says which
- [ ] Services stop on a normal container exit and start again on resume (tests); finish-worker removes the worker's service project and volumes even when it keeps a worktree with changes (tests); prune removes and stops service projects whose worker is not recorded (tests)
- [ ] A failure (compose v2 missing, a service that never gets healthy) refuses the launch with a named cause and stops what was started (tests)
- [ ] Project names with capitals and dots are normalised the same way at start, stop, finish and prune (tests)
- [ ] With worker_services absent, the launch, finish-worker and prune behave and print exactly as today (tests)
- [ ] The /maestro page shows and saves worker_services through the existing config model and IPC (tests)
- [ ] Docs: the Docker-worker user docs explain the setting, the main-checkout rule and its consequence, the MAESTRO_WORKER_SERVICES justfile pattern and the clean-up guarantees; maestro-architecture and the config-model skill are updated
- [ ] Live check owed to the user, listed in the done report: in acces-portail-email with worker_services ["postgres"] and its justfile adapted (a project-side hand-off), `just test` passes in a Docker worker against the sidecar PostgreSQL, and two workers run at once without a clash
- [ ] Plugin patch version bumped, libs regenerated, mirrors refreshed, parity test green, full `just verify` green

## Touched surfaces

- apps/maestro/src/core/worker-runtime.ts (workerRunArgs, new services spec, compose command and override builders) and apps/maestro/src/core/plugin-entries/maestro-worker-runtime.ts
- plugins/maestro/scripts/maestro-worker-runtime.cjs (launch, resume, exit handling, prune) and its .claude/scripts mirror
- plugins/maestro/scripts/maestro-epic.cjs (finish-worker) and its .claude/scripts mirror
- apps/maestro/src/core/config.ts, apps/maestro/src/core/types.ts, apps/maestro/src/main/ipc.ts, apps/maestro/src/shared/ipc.ts, apps/maestro/src/renderer/src/routes/maestro.tsx (worker settings section)
- apps/maestro/test/core worker-runtime, epic and config tests
- plugins/maestro/skills/maestro-install/references/herdr.md, .claude/skills/maestro-architecture, apps/maestro/.claude/skills/maestro-config-model/SKILL.md, .claude/skills/task-queue (epics sub-concept, where finish-worker is described)
- plugins/maestro/.claude-plugin/plugin.json (version); generated plugins/maestro/scripts/lib/*.cjs and .claude/scripts mirrors
- Merge order: open tasks 256 (workerRunArgs / workerMounts) and 284 (finish-worker's removeTaskCheckout in maestro-epic.cjs) merge before this task; this task rebases onto them. 280 (finish-worker / tab close): parallel OK, whoever merges second rebases. Whoever merges later runs pnpm refresh:runtime and takes the next patch version
- Within the worker-services epic: merges last, after the credentials and Dockerfile-fragment tasks (worker-runtime.ts, launcher, config model and page)

## Blocked by

None — can start immediately
