# 287 — manager review (direction brief), round 1

## Goal

A Docker worker reaches the project's compose services, which Maestro starts on the host as a per-worker compose project, as set by `worker_services` in .claude/maestro.json. The first implementation round is done: @backend (core, launcher, finish-worker, prune, config/IPC) and @frontend (the /maestro page). Uncommitted, in the worktree /home/superadmin/gits/maestro-task-287.

## Deviations

- Additional refusal beyond the ticket: a listed service with `network_mode` is refused, because the worker's network cannot reach it.
- `container_name` is refused on any service compose starts, dependencies included, not only on the listed services. The message names the listed service that pulls the dependency in.
- The launcher also refuses compose older than 2.24 (the `!reset` minimum), not only a missing compose v2.
- Known gap, not fixed: if the launch fails after the services start but before `docker run` (run-args build, add-worker record, mount-point creation), the services stay up until `finish-worker`. `prune` does not catch this, because the worker is still recorded.

## Decisions

- **Project name:** `maestro-svc-<project segment>-<worker, lowercased, [a-z0-9_-], up to 40 chars>-<6 hex of sha256(raw worker name)>`. The hash keeps `W.1` and `w-1` apart, and the name is a pure function of the main checkout and the worker name.
- **Override:**
  - Every started service gets `ports: !reset []`.
  - Each listed service keeps its own networks and joins `maestro_worker_net`, named `<project>-net`, with its service name as alias.
  - A network or volume with a fixed `name:` gets `name: !reset null`, so it is per-project; external ones stay shared.
  - Started services are labelled with the worker and project.
- **Compose version:** `!reset` was confirmed with the local Docker Compose v5.7.1, running the generated override through `docker compose config` (the ports were removed, the names became project-scoped, the aliases were kept). The 2.24 minimum is taken from the compose docs and enforced through `docker compose version --short`.
- **Stop and remove:** plain `docker` filtered on the `com.docker.compose.project` label, so they need neither the compose file nor the override.
- **Prune:** keeps a project whose worker is recorded (unfinished in any epic) or whose worker container still runs, and removes the others.
- **Absent setting:** no extra docker call or output in launch, finish-worker or prune.
- **Page:** a WorkerServicesCard after WorkerSecretsCard. It takes space- or comma-separated names, saves through new IPC (`data:worker-services`, `project:worker-services:set`), and gives the main-checkout hint. It does not check names against the compose file; the launcher does that at launch.

## Touches

- apps/maestro/src/core: `worker-runtime.ts`, the new `worker-services.ts`, `types.ts`, `config.ts`, `contracts.ts`, `index.ts`, and `plugin-entries/maestro-worker-runtime.ts` and `maestro-epic.ts`
- apps/maestro/src: `main/ipc.ts`, `shared/ipc.ts`, `preload/index.ts`, `renderer/src/routes/maestro.tsx`
- plugins/maestro/scripts: `maestro-worker-runtime.cjs`, `maestro-epic.cjs` (finish-worker), and the regenerated `lib/maestro-worker-runtime.cjs`, `lib/maestro-epic.cjs` and `lib/maestro-rule-move.cjs`
- plugins/maestro/.claude-plugin/plugin.json: 0.16.76 to 0.16.77
- Tests: apps/maestro/test/core/worker-services-287.test.ts (34) and apps/maestro/test/renderer/worker-services-287.test.ts
- Docs are not done yet (@scribe, later). The `.claude/scripts` mirrors are not refreshed yet (the user's `pnpm refresh:runtime` comes before the commit).

## Sibling impact

- Task 284 (finish-worker's `removeTaskCheckout` in maestro-epic.cjs) is still open and blocked by 288. The ticket says 284 merges before 287 and 287 rebases onto it. The finish-worker change here runs the service removal before the worktree step, so the rebase touches the same function.
- 280 (tab close at finish): parallel OK. The docs will record the order relative to the tab close.
- The plugin version is 0.16.77; whoever merges later takes the next patch.

## Questions

1. Is the `network_mode` refusal, and `container_name` on dependencies, acceptable as an extension of the ticket's refusals?
2. Is the known gap (services left running after a failure between start and `docker run`, cleaned up only by finish-worker) acceptable, or should the launcher stop them on any failure after they start?
3. Should 287 wait for 284 to merge before landing, as the ticket's merge order says?

## Verified

- Commit: none yet. The work is uncommitted in the worktree on task-287, based on 7b72028a.
- Run:
  - `just typecheck`: pass
  - worker-services-287 (core): 34/34
  - 17 affected core test files: 436 pass, 5 skipped, 2 fail. Both failures are parity checks on the stale `.claude/scripts` mirrors and wait for `pnpm refresh:runtime`.
  - 10 renderer test files: 71/71
- Full verification left to the landing.
