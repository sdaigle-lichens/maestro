# Direction brief: task 258

## Goal
A Docker worker asks once for `pnpm --dir <its task worktree> refresh:runtime` before its commit stop, waits, re-runs parity and full verification, then sends a green commit request. Part 3: name the lock holder in the merge's lock wait.

## Deviations
- Part 3 applies: the wait is `waitForLocks` in apps/maestro/src/core/landing.ts (landing.lock_files). Holder parsing (JSON or key: value lines; keys kind, concepts, started, pid) is a guess, since no real code-graph lock file was available. An unrecognised shape leaves the message as today.
- `refreshRuntimeWords` in worker-runtime.ts has no live caller (only re-exports). Workers read the instruction as prose from the orchestrator template and land-the-task skill, so those carry the worktree command. The function takes an optional worktree and otherwise says to use `git rev-parse --show-toplevel`.
- Worker has no worktree env var to pass; the worktree path is worked out by the worker from its own checkout.

## Decisions
- Host wording byte-for-byte unchanged; Docker wording covers manager-approval vs own-pane routing.
- Patch bump 0.16.29 -> 0.16.30.

## Touches
apps/maestro/src/core/worker-runtime.ts, landing.ts, plugin-entries/maestro-session.ts (lockHolder export), the three regenerated libs, maestro-task-status.cjs, plugins/maestro/templates/maestro/SKILL.md, skills/land-the-task/SKILL.md, .claude/skills/maestro-architecture/SKILL.md, plugin.json, tests worker-runtime.test.ts and landing-192.test.ts.

## Sibling impact
Rendered orchestrator STEPS and .claude/scripts mirrors are stale until the host runs the refresh; 5 parity-related tests fail only for that reason.

## Questions
None.
