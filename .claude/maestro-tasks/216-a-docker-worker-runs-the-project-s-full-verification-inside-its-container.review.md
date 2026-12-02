# Direction brief: task 216

## Goal
A Docker worker runs the full verification (just verify) in its container without breaking the host's node_modules in the same worktree.

## Deviations
- Approach (a) chosen by design reasoning only: no docker in this worker, so no measurement. Approach (b) rejected (needs project config changes, misses postinstall binaries such as electron, depends on host and container arch matching).
- All start-time measurements, the rust-just@1.40.0 pin, worker-worktree in a real container and install under Docker are unverified. The user times them on the host.

## Decisions
- The worktree is created inside the container in an empty mount point, and git worktree add refuses a non-empty directory, so node_modules mounts cannot be in place before checkout. The launcher runs worker-worktree in a throwaway container, creates the mount points, installs from the lockfile, then starts the worker.
- Container-only node_modules folders per workspace package, host-owned under ~/.cache/maestro/worker-modules/<project>/<worker>/; pnpm store in named volume maestro-pnpm-store-<hash>.
- A failed install prints a maestro worker: line and the worker still starts; MAESTRO_WORKER_NO_INSTALL=1 skips it. Image layout 9 installs rust-just when the project has a justfile. finish-worker removes the modules folders.
- Orchestrator template and maestro-manager guidance now say to run the full verification in the container before asking for the commit stop.

## Touches
apps/maestro/src/core/worker-runtime.ts, epics.ts, plugin-entries/maestro-worker-runtime.ts, plugins/maestro/scripts/maestro-worker-runtime.cjs and its generated lib, orchestrator template, maestro-manager skill, maestro-architecture skill, plugin.json 0.16.3 to 0.16.4, new test worker-modules-216.test.ts.

## Sibling impact
Version and libs overlap tasks 213 and 212: whoever merges second rebases and rebuilds. 214 depends on this task.

## Questions
None open; the manager already directed: proceed by design, user measures on the host.
