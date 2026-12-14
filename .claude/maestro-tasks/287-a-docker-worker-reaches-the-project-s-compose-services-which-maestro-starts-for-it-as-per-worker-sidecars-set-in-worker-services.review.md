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

## Commit stop (after the full success path)

### Since the direction review
- Manager m003 on-track, with one direction: a failure after the services start must stop them. Done by @backend (`runStepsHoldingServices`), tested at unit and launcher level.
- @test: lifecycle tests through the real scripts, then a second round from the reviewer's FAIL that added finish-worker of a Docker worker without the setting and prune compared byte for byte with base 7b72028a.
- @reviewer: SUCCESS on the second pass. Non-blocking warnings:
  - the `MAESTRO_TEST_FAIL_STEP` test hook stays in the launcher;
  - an invalid stored value cannot be cleared from the page;
  - prune and finish-worker run silent docker queries without the setting (output unchanged).
- @scribe: herdr.md (with an illustrative justfile snippet), maestro-architecture, workers-and-landing (and container.md), task-queue epics.md and maestro-config-model.
- The user ran `pnpm --dir <worktree> refresh:runtime`. Its mirrors and `.claude/maestro.json` runtimeVersion 0.16.77 are included.

### Verified on the uncommitted tree (base 7b72028a)
- task-287 test files (core, launch, lifecycle, renderer) plus parity: 117/117
- parity plus worker-docs-291: 46/46
- `just typecheck`: pass
- lint and Prettier check: clean (reviewer)
- Full verification left to the landing.

### Proposed commit (task-287, all 37 changed or new files, staged by path)

```
feat(maestro): run a Docker worker's compose services as per-worker sidecars (worker_services)

worker_services in .claude/maestro.json lists compose services from the main
checkout's compose file. Before docker run the launcher starts them as a
per-worker, normalised compose project with a generated override (published
ports reset, a maestro-owned network with service-name aliases), waits for
health, and the worker joins that network with MAESTRO_WORKER_SERVICES set.
Services stop on a normal exit and on any launch failure after they start;
finish-worker removes them with their volumes; prune removes the services of
unrecorded workers. The /maestro page edits the setting. Docs, regenerated
libs, refreshed mirrors and plugin 0.16.77.

Task: 287-a-docker-worker-reaches-the-project-s-compose-services-which-maestro-starts-for-it-as-per-worker-sidecars-set-in-worker-services.md

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

## Commit stop after the rebase (HEAD 64cea0d0, on main e4e9a8a5)

- The first commit (approved r010, f1b6b577) was rebased twice: onto 286 (d84877b1), then onto 300 (e4e9a8a5). It is now 64cea0d0.
- Conflicts, resolved with the user's approval:
  - ipc.ts imports: kept 286's `workerImageView` and `workerImageSave` with 287's `parseWorkerServices`.
  - Three SKILL.md stamps: main's `last-update`, with the version one step past main's (maestro-architecture 2.9, task-queue 5.9, workers-and-landing 3.7).
  - maestro-epic.cjs bundle and mirror: rebuilt by the user's `pnpm refresh:runtime`.
  - scribe-output: main's copy, then re-extracted.
- 300 took plugin 0.16.78, so 287 takes 0.16.79.
- Verified on the rebased tree:
  - `just typecheck`: pass
  - parity, the four task-287 files and the three task-300 files: 331/331
- Full verification left to the landing.

### Proposed follow-up commit (5 files, staged by path)

Files:
- plugins/maestro/.claude-plugin/plugin.json
- .claude/maestro.json
- scribe-output/maestro-architecture.ast.json
- scribe-output/maestro-config-model.ast.json
- scribe-output/workers-and-landing.ast.json

```
chore(maestro): plugin 0.16.79 and re-extracted skills after rebasing 287 onto main

Task: 287-a-docker-worker-reaches-the-project-s-compose-services-which-maestro-starts-for-it-as-per-worker-sidecars-set-in-worker-services.md

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

## Merge stop (task-287 at 55a18892 into main at e4e9a8a5)

- Commits: 64cea0d0 (the feature) and 55a18892 (plugin 0.16.79, runtimeVersion, re-extracted scribe-output). The follow-up was approved as r011.
- Full verification green on it: `tested --base e4e9a8a5` ran `pnpm verify` on 55a18892 and recorded GREEN. The merge skips its own run when the code is identical.
- Epic report: r012.
- Merge plan: MERGE-PLAN READY, BEHIND 0, merges clean.
  - One step: `maestro-task-status.cjs merge` (SANDBOX-BLOCKED, so the user runs it).
  - Bookkeeping only: epic state, inbox r011 and r012, this review file.
- The branch changes host-run files: `.claude/scripts/**`, `.claude/skills/**`, `.claude/maestro.json`.
- Open: merge order relative to 284 (containerized-workers), for the user to decide.
