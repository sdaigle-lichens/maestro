# Manager review brief: task 262, round 1

## Goal
Each project can list extra apt packages and a pinned Rust version for its own worker image in .claude/maestro.json (worker_image); Docker stays out of the container (socket never mounted) and a Docker-needing step is handed to the user as a host command.

## Deviations
- The live image build proof (just --version 1.59.0; jq and cargo with a test setting) and the just-comment pending -> verified change are NOT done: a container cannot build images. They go to the user on the host at the end.
- pnpm refresh:runtime must be run on the host; mirrors/parity are stale until then.

## Decisions
- worker_image = { apt?: string[], rust?: "x.y.z" }; one validator parseWorkerImage() used by the launcher, the Dockerfile builder and the settings page.
- Setting enters the image tag inputs only when set, so no-setting images/tags stay byte-identical; changing it changes the tag (rebuild expected).
- Rust via rustup at the exact version (adds curl gcc libc6-dev).
- Added a "Worker image tools" card to the /maestro page (new worker-image config slice), since the page lists other worker settings.

## Touches
apps/maestro: core/worker-runtime.ts, types.ts, contracts.ts, config.ts, index.ts, shared/ipc.ts, preload, main/ipc.ts, renderer routes/maestro.tsx, three new tests. plugins/maestro: scripts/maestro-worker-runtime.cjs, generated lib, templates/maestro/SKILL.md, plugin.json 0.16.35. .claude/skills/maestro-architecture/sub-concepts/hooks.md.

## Sibling impact
Overlaps other open plugin tasks (260, 217, 222, 225, 256 on worker-runtime.ts): whoever merges second rebases and takes the next patch version.

## Questions
None.
