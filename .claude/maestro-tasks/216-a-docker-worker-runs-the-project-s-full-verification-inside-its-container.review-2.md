# Commit review: task 216

## Changed
- `apps/maestro/src/core/worker-runtime.ts`, `epics.ts`, `plugin-entries/maestro-worker-runtime.ts`: container-only node_modules mounts per workspace package, pnpm store named volume, prepare and install argument builders, image layout 9 (rust-just when the project has a justfile), `finish-worker` removes the worker's module folders.
- `plugins/maestro/scripts/maestro-worker-runtime.cjs` (launcher) and the regenerated `scripts/lib/maestro-worker-runtime.cjs`, `scripts/lib/maestro-epic.cjs`.
- Guidance: `plugins/maestro/templates/maestro/SKILL.md`, `plugins/maestro/skills/maestro-manager/SKILL.md` (Docker worker runs the full verification before asking for the commit stop).
- Docs: `.claude/skills/maestro-architecture`, `task-queue/sub-concepts/epics.md`, `plugin-libs-parity`.
- `plugins/maestro/.claude-plugin/plugin.json` 0.16.3 to 0.16.4 (patch).
- Tests: `worker-modules-216.test.ts`, `worker-launcher-lib-216.test.ts`, `worker-runtime.test.ts`.

## Did
- @backend: implementation, then fixed the reviewer's blocker (`workerPrepareArgs` was not exported by the plugin entry).
- @test: two rounds. @reviewer: round 1 FAIL (that blocker), round 2 pass. @scribe: docs.
- Manager review m025: on-track.

## Deviations from the ticket
- Approach (a) chosen by design reasoning, not measurement: no Docker in the worker container. Start-time measurements are unverified; the user times them on the host (commands are in the done report).
- The real-Docker test skips when Docker is absent.

## Verified
Commit verified: e84b315 plus the uncommitted working tree in /home/superadmin/gits/maestro-task-216, after the user's `pnpm refresh:runtime` on the host (mirrors, STEPS and runtimeVersion 0.16.4 updated, uncommitted). The commit does not exist yet; its SHA follows after approval. `just` is not installed in this container, so this is NOT `just verify`; the per-package equivalents were run with MAESTRO_WORKER_RUNTIME, MAESTRO_WORKER_BASE, MAESTRO_WORKER_BRANCH and CLAUDE_CODE_CHILD_SESSION unset:
- vitest parity, refresh-runtime-script, worker-runtime, worker-launcher-lib-216, worker-modules-216: exit 0, 5 files, 118 passed, 1 skipped (real-Docker, no docker).
- `pnpm --filter maestro exec vitest run --project unit`: exit 0, 258 files passed, 4969 passed, 14 expected fail, 6 skipped (4989). Green.
- `pnpm --filter maestro run typecheck`, `lint`, `check`: exit 0 each.
- `pnpm --filter './packages/*' run --if-present lint`, `typecheck`, `check`: exit 0 each.
- `pnpm exec eslint plugins/maestro/scripts`: exit 0. `pnpm exec prettier --check plugins --ignore-path .prettierignore`: exit 0.
- Not run: root `pnpm test` (hangs here), `just verify` (just not installed; the user runs it on the host before the merge). Timings and the real-Docker check stay unverified.

## Proposed commit message
feat(workers): a Docker worker runs the project's full verification in its container (task 216)

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>
