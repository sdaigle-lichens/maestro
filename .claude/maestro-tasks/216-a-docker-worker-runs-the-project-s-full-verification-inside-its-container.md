# A Docker worker runs the project's full verification inside its container

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Reported by multi-epic-coordination (note n017): a Docker worker cannot run the test suite. Its container bind-mounts the repository and the task worktree at their host paths, so it sees the host's node_modules, built for macOS, while it runs Linux arm64; vitest (and any other tool with a native binary: esbuild, rollup, electron and the like) does not start. Workers could only run typecheck and lint, so every test failure surfaced later in a host just verify, costing a report round plus about 110 s each time (4 times across tasks 210 and 211).

Make a Docker worker able to run the project's full verification (just verify here) itself, before it asks for the commit stop, without breaking the host's own node_modules in the same worktree. Two candidate approaches, pick by measurement: (a) container-only volumes over each node_modules folder in the worktree (root and each workspace package), filled by an install inside the container at worker start, with the pnpm store in a persistent named volume so later workers reuse it; (b) have the host install also fetch the Linux arm64 native packages (pnpm supportedArchitectures) so one node_modules serves both. Note the host still runs its own verification on the same worktree during landing, so whichever is chosen must leave the host side working. Assumed, unverified: that the task worktree's node_modules is created by the host install in worker-worktree; confirm before designing around it.

The worker side must then actually use it: the orchestrator or worker guidance that today tells a Docker worker it can only run targeted checks should say to run the full verification in the container. Cover the change with tests in the worker-runtime test style (the docker run arguments, the mounts, the install step) and one real check if Docker is available on the machine, skipped otherwise. Update the containerized-workers docs and the maestro-architecture skill where they describe what a container can run. This is plugin runtime code: rebuild the plugin libs, bump the maestro plugin patch version, and the user runs pnpm refresh:runtime.

## Acceptance criteria

- [ ] In a Docker worker's container, the project's full verification (just verify) starts and runs the test suite, not only typecheck and lint
- [ ] The host can still run just verify in the same task worktree after the container did, and the other way round
- [ ] A second worker does not re-download every package (the store or the packages are reused), and the report states the measured worker start time before and after
- [ ] Worker guidance tells a Docker worker to run the full verification before asking for the commit stop
- [ ] Tests cover the new docker run arguments or install step; a real-Docker check runs when Docker is available and is skipped otherwise
- [ ] Plugin libs rebuilt, maestro plugin patch version bumped, parity test passes after pnpm refresh:runtime
- [ ] just verify passes on the host

## Touched surfaces

- apps/maestro/src/core/worker-runtime.ts (mounts, docker run args, image or start-up install)
- pnpm-workspace.yaml or .npmrc (only for approach b)
- worker guidance in the maestro-manager skill and the orchestrator template, plugins/maestro/skills/**
- plugins/maestro/scripts/lib/*.cjs (generated), plugins/maestro/.claude-plugin/plugin.json (version), .claude/scripts mirrors
- .claude/skills/maestro-architecture (docs)
- version and libs overlap 213 and multi-epic-coordination 212: whoever merges second rebases and rebuilds
- 214 is blocked by this task so its worker can run the suite it changes

## Blocked by

None — can start immediately
