# A Docker worker asks once for pnpm refresh:runtime naming its own worktree, before its commit stop, so the commit request arrives green

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

When a containerized (Docker) worker's change needs the tracked runtime refreshed (rebuilt plugin libs, `.claude/scripts` mirrors, orchestrator STEPS, settings hooks), it cannot run `pnpm refresh:runtime` itself: `.claude/scripts` and `.claude/settings.json` are read-only in the container by design, and that stays so (the refresh runs the branch's own package script and would let a worker rewrite the hooks that guard it). Today the worker's instruction, injected by the worker runtime and repeated in the orchestrator template and the land-the-task skill, tells the user to run exactly `pnpm refresh:runtime` "in this repository (the container's repo is the same folder)". That wording predates task worktrees: a Docker worker now works in its own task worktree, so the user runs it in the main checkout, which rewrites main's `.claude/maestro.json` (runtimeVersion, syncedFrom) and leaves the worktree's mirrors stale (verified in this epic: tasks 241 and 257 both needed a manager correction, and note n025 records main being rewritten). Wanted: (1) the request names the worktree, as one exact host command the user can paste with the `!` prefix, `pnpm --dir <the worker's task worktree, absolute path> refresh:runtime`, worked out from the worker's own worktree, never a guessed path, in every place that words it, including messages in source code (the worker-runtime instruction, the orchestrator template's containerized-worker paragraph and the land-the-task skill). Host workers keep their existing wording. (2) Order: the worker asks for the refresh once its changes to the plugin are complete and before it asks for the commit stop, waits for the user (or the manager relaying the user) to say it ran, then re-runs the parity test and the full verification, and only then sends the commit request, so the request reports a green suite. Under manager approval the request goes to the manager like the worker's other host steps (the manager relays it to the user, who runs it); with no manager, it asks the user in its own pane. The worker never presents a parity failure caused only by a missing refresh as a red suite at its commit stop. (3) The host merge's wait message for code-graph's refresh lock (`scribe-output/.refresh-skills.lock`, held by code-graph's unattended skills update; a merge waited 90 s on it on 2026-12-06) names the lock's holder when the lock file records one (code-graph 0.3.62, its task 094, records kind of run, concepts, start time and pid), and stays as today when it does not. Assumed, unverified: where the merge waits on that lock (not found by a search for the lock's file name in the plugin scripts or core sources); find it first, and if maestro has no such wait (the wait is code-graph's own), drop part (3) and say so in the done report. Also: tests for the new wording (worktree path present, host wording unchanged) and for the lock-holder message if part (3) applies, the maestro-architecture skill's description of the containerized-worker refresh step, the plugin version bump (patch), regenerated libs, the refresh:runtime mirrors and the parity test.

## Acceptance criteria

- [ ] A Docker worker's refresh request is one exact command naming its own task worktree by absolute path (`pnpm --dir <worktree> refresh:runtime`), in the worker-runtime instruction, the orchestrator template and the land-the-task skill; a host worker's wording is unchanged (tests)
- [ ] The instructions have a Docker worker ask for the refresh before its commit stop, wait for it, re-run the parity test and the full verification, and only then send the commit request with the green result
- [ ] Under manager approval the refresh request reaches the manager; without a manager it is asked in the worker's own pane
- [ ] If maestro's merge waits on code-graph's refresh lock, the wait message names the holder when the lock file records one and is unchanged otherwise (tests); if maestro has no such wait, the done report says so and nothing is changed for it
- [ ] The maestro-architecture skill describes the refresh step for containerized workers
- [ ] Full suite green; plugin version bumped (patch), libs regenerated, refresh:runtime run for the worktree and the parity test passes

## Touched surfaces

- apps/maestro/src/core/worker-runtime.ts (refresh instruction) and its generated plugin lib; .claude/scripts mirrors
- plugins/maestro/templates/maestro/SKILL.md (containerized-worker paragraph) and the rendered orchestrator STEPS
- plugins/maestro/skills/land-the-task/SKILL.md
- plugins/maestro/scripts/maestro-task-status.cjs or its source, only if the merge waits on the refresh lock
- .claude/skills/maestro-architecture
- tests under apps/maestro/test
- plugins/maestro/.claude-plugin/plugin.json (version)
- Merge order: runs alone, next after 257 (merged); 256 (which carried this as an optional follow-up in note n025) and any later Docker task rebase after it; whoever merges later takes the next patch version, rebuilds libs and runs refresh:runtime

## Blocked by

None — can start immediately

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q001 (2026-12-07T02:57:59.116Z)

Question:

> Task 258 implementation is complete and the manager review passed. The generated copies in the worktree are stale, so 5 parity-related tests fail only for lack of a refresh. I need the host to run, in a terminal:
>
> ! pnpm --dir /home/superadmin/gits/maestro-task-258 refresh:runtime
>
> Please relay it to the user and tell me when it ran. I will then re-run the parity test and the full verification, and run @test, @reviewer and @scribe before the commit request.

Answer:

> The user ran `pnpm --dir /home/superadmin/gits/maestro-task-258 refresh:runtime` on the host. Re-run the parity test and the full verification, then continue with @test, @reviewer and @scribe and send the commit request with the result.
