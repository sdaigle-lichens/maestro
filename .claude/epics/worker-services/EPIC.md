# Epic: worker-services

## Goal

Docker workers run a full ticket, tests and infra included, with temporary credentials, extra tools and project services provided by the host, without host control

## Scope

Depends on epics: none (merge order against open containerized-workers tasks 279, 283, 256 and 284 is recorded in each task's touched surfaces).
Covers: (1) credentials for Docker workers: an env file and a read-only credentials folder outside the repo; (2) a project Dockerfile fragment on maestro's fixed worker image; (3) project compose services started by maestro as per-worker sidecars.
Out of scope: a host-exec channel and the docker socket in the worker (both escape the container); a custom base image (see Decisions); project-side changes in the motivating projects (acces-portail-email, bxl-racinette), which are hand-offs named in the done reports.
Expansion: now. Three tasks, no blockers between them; merge order 1, 2, 3.

## Merge plan

Base branch for every task: `main` (origin/HEAD). Workers never bump `plugins/maestro/.claude-plugin/plugin.json`; whoever merges rebases onto main, runs `pnpm refresh:runtime` and takes the next patch version.

| Order | Task | Base | Must merge after | Shared surfaces with siblings |
| --- | --- | --- | --- | --- |
| 1 | 285 credentials (env file + ro folder) | main | 279, 283, 256 (merged) from containerized-workers | worker-runtime.ts, launcher .cjs, config.ts/types.ts/ipc, maestro.tsx, herdr.md, maestro-config-model skill, plugin.json, libs + mirrors |
| 2 | 286 Dockerfile fragment | main | 285; 279, 283 | same as 285 (image spec/tag inputs part) |
| 3 | 287 compose sidecars | main | 285, 286; 256 (merged), 284; 280 (done) parallel | same as 285, plus maestro-epic.cjs finish-worker, task-queue skill |
| 4 | 313 settings-card hook + ipc.ts helpers (epic-end scout follow-up) | main | none in this epic; 263 and 213 parallel OK, the second rebases | maestro.tsx (every card), ipc.ts, core index.ts, maestro-config-model skill; no plugin files, no version bump |

All three may run in parallel; only merges follow the order.

## Decisions

- 2026-12-11 (user): image extension is a Dockerfile fragment on maestro's fixed base, not a custom base image. Reasons (plan review F2): every layer assumes Debian trixie, node 22 at /usr/local and a root build user; the tag input for the base is only the image string, so a republished team image would go stale; the one real candidate (bxl-racinette's devops image, python:3.13-slim-trixie, no node) would fail at maestro's first RUN. A base override stays possible later if a real case appears (ImageSpec.baseImage already exists).
- 2026-12-11 (user, F4): credential expiry is handled by a read-only mounted credentials folder in addition to the env file, so a host refresh reaches a running worker.
- 2026-12-11 (user, F8): project services run as maestro-owned per-worker sidecars, not through a host setup command plus host.docker.internal. User's words: "i know it results in more overhead, but I prefer option B because it makes maestro more autonomous and self aware and self contained of the whole project's setup".
- 2026-12-14 (user): 285 merges ahead of containerized-workers 279/283 (no worker on them); they rebase onto it. Whichever of 283/285 lands second replaces 283's "no credential is carried" passage with the opt-in rule (note n037 to containerized-workers).
- 2026-12-14 (user): 287 merges ahead of containerized-workers 284 (not started, blocked by 288); 284 rebases onto it, and its finish-worker teardown must keep 287's service removal before the worktree step (note to containerized-workers).
- Plan review (2026-12-11): findings F1–F14 all agreed or withdrawn; their resolutions are folded into the three tasks.
