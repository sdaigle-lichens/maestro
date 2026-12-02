# Report r042: 216-a-docker-worker-runs-the-project-s-full-verification-inside-its-container.md

- Task: 216-a-docker-worker-runs-the-project-s-full-verification-inside-its-container.md
- Written: 2026-12-02T12:47:51.998Z
- From session: containerized-workers-216

# Done report: task 216 (a Docker worker runs the project's full verification in its container)

**Commit:** 45929fef9f128d7d79e8b11e1933afbbb9c06bb8 on task-216 (20 files, committed by the user on the host with the proposed message).

## Outcome
Implemented and reviewed. The measurements and the real-Docker check are unverified (no Docker in the worker, by design). Approach (a) was chosen by design reasoning, not measurement; the user confirms it from the host numbers below.

- A Docker worker gets container-only `node_modules` folders per workspace package, host-owned under `~/.cache/maestro/worker-modules/<project>-<hash8>/<worker>/`, so the host's own `node_modules` is never touched. The pnpm store is a named volume, `maestro-pnpm-store-<hash>` (pnpm only).
- The launcher runs `worker-worktree` in a throwaway container, creates the mount points, installs from the lockfile, then starts the worker. A failed install prints a `maestro worker:` line and the worker still starts. `MAESTRO_WORKER_NO_INSTALL=1` skips the install.
- Image layout 9 installs `rust-just` when the project has a justfile. `finish-worker` removes the worker's module folders.
- The orchestrator template and the maestro-manager skill tell a Docker worker to run the full verification in the container before asking for the commit stop.
- Docs updated: maestro-architecture, task-queue `epics.md`, plugin-libs-parity. Plugin version 0.16.3 to 0.16.4. Libs rebuilt; the user ran `pnpm refresh:runtime`.
- Reviewer round 1 failed on a real defect: the launcher called `rt.workerPrepareArgs`, which the plugin entry did not export. Fixed, with `worker-launcher-lib-216.test.ts` guarding the class.

## Verification
This is not `just verify`: `just` is not installed in this container (old image, layout 8). These are the per-package equivalents, run in the worktree after the user's `pnpm refresh:runtime`, with MAESTRO_WORKER_RUNTIME, MAESTRO_WORKER_BASE, MAESTRO_WORKER_BRANCH and CLAUDE_CODE_CHILD_SESSION unset. They ran on the uncommitted tree that became commit 45929fe. I did not re-run them on the commit itself, because the container's view of the worktree's git state is stale (`git status` there shows both modified and untracked entries for files the commit already holds).

| Command | Result |
| --- | --- |
| vitest parity, refresh-runtime-script, worker-runtime, worker-launcher-lib-216, worker-modules-216 | exit 0, 118 passed, 1 skipped (real-Docker, no docker) |
| `pnpm --filter maestro exec vitest run --project unit` | exit 0, 258 files, 4969 passed, 14 expected fail, 6 skipped |
| `pnpm --filter maestro run typecheck`, `lint`, `check` | exit 0 each |
| `pnpm --filter './packages/*' run --if-present lint`, `typecheck`, `check` | exit 0 each |
| `pnpm exec eslint plugins/maestro/scripts` | exit 0 |
| `pnpm exec prettier --check plugins --ignore-path .prettierignore` | exit 0 |

Not run: the root `pnpm test` (it hangs here) and `just verify`. The user runs the real `just verify` on the host before the merge.

## Unverified
- All start-time measurements.
- The `rust-just@1.40.0` pin.
- `worker-worktree` and the install running in a real container.
- Store reuse by a second worker.
- The host and the container verifying the same worktree in turn.
- The real-Docker test, which skips without Docker.

## Host commands to time a first and a second worker start
Run from the repository root on the host. The launcher prints a line to stderr: `worktree ready in X s, dependencies installed in Y s (start total Z s)`. Note it for each run. Use a task that is ready and unclaimed.

1. Build the image (layout 9): `node .claude/scripts/maestro-worker-runtime.cjs image`
2. First start (empty pnpm store volume): `time node .claude/scripts/maestro-worker-runtime.cjs run --name w1 .claude/maestro-tasks/<task>.md`
3. Finish that worker: `node .claude/scripts/maestro-epic.cjs finish-worker containerized-workers w1`
4. Second start (store volume reused): `time node .claude/scripts/maestro-worker-runtime.cjs run --name w2 .claude/maestro-tasks/<task>.md`
5. Confirm the store was reused: `docker volume ls | grep maestro-pnpm-store` shows a single volume, and the second run's install time is much shorter than the first.
6. Confirm both sides work on one worktree: run the full verification in the worker's container, then `just verify` on the host in the same worktree, and the other way round.

For the "before" figure, launch a worker from the previous commit (no install step). Compare first against second to see the store reuse.

## Findings and suggested ticket changes
- Tests spawned inside a container see the MAESTRO_WORKER_* variables and fail (73 failures observed). A follow-up should scrub those variables in the test setup.
- The root `pnpm test` (turbo) hangs in a container.
- The manager-side approval recording failed twice (now task 219). Each host change to `state.json` or `status.json` also forced a worker restart.

## Post-mortem
- Reviewer round 1 caught a launcher calling an unexported function; the tests imported from `src`, not the built lib.
- The first `@backend` handoff line used a non-route label and needed a correction.
- `report` refuses a pre-commit SHA, so a status question could not go through it; `approval-request` was the route.
