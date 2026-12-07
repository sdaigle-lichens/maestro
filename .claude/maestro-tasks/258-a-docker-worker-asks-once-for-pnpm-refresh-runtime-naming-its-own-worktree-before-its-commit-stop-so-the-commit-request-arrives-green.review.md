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

## Verified
Base HEAD 5f15ded plus the uncommitted task-258 tree: @test ran the full just verify green (310 files, 6076 passed, 0 failed) and parity 44 passed after the host ran refresh:runtime. @scribe then edited two docs under .claude/skills/task-queue/sub-concepts; a final just verify is re-run on that tree before this commit request.

## Proposed commit
feat(worker): docker worker asks once for pnpm --dir <worktree> refresh:runtime before its commit stop; merge lock wait names the holder (task 258)

Plugin version 0.16.30. Includes regenerated libs and the refresh:runtime mirrors.

## Merge plan
Merge task-258 (commit b7d58be) into the default branch on the host with:
! CLAUDE_PROJECT_DIR='/home/superadmin/gits/maestro' node '/home/superadmin/gits/maestro/.claude/scripts/maestro-task-status.cjs' merge '258-a-docker-worker-asks-once-for-pnpm-refresh-runtime-naming-its-own-worktree-before-its-commit-stop-so-the-commit-request-arrives-green.md'
Plugin version is 0.16.30; whoever merges later rebuilds libs and runs refresh:runtime.
