## Goal
Docker worker image gets git >= 2.42 and an optional list of extra node majors (worker_image.node), so a project's suite can be green in the container.

## Deviations
- Git source: bookworm-backports has NO git package; trixie ships 2.47.3. BASE_IMAGE moved to node:22-trixie-slim (verified against Debian indexes 2026-12-08; reasoning in notes/273-notes.md).
- The /maestro page save used to drop worker_image.node, so config.ts/types.ts/ipc.ts now preserve it (small extra).
- code-graph's repo is not mounted in this worker: why its tests need a second node is unconfirmed; layout /opt/node/<major>/bin/node is chosen from the task text.
- Real image build not done (no Docker here): host command pending.

## Decisions
- worker_image.node: list of 2-3 digit major strings, each copied from node:<major>-trixie-slim /usr/local to /opt/node/<major>/; PATH untouched, default node stays first. "22" refused (the default).
- node joins image tag inputs (layout 10); stale-image message names what changed.

## Touches
apps/maestro/src/core/worker-runtime.ts, config.ts, types.ts, ipc.ts, the /maestro page card, worker-runtime tests (new worker-image-273.test.ts), plugin libs (generated), plugin.json 0.16.43, maestro-architecture hooks sub-concept, maestro-config-model skill.

## Sibling impact
Task 256 also touches worker-runtime.ts, libs and plugin.json: whichever merges second rebases. A base-image move to trixie may affect project-pinned playwright browsers (Debian 13 support).

## Questions
None blocking. Follow-up for code-graph (done report): missing graph.db in a fresh worktree; its tests should create it.
