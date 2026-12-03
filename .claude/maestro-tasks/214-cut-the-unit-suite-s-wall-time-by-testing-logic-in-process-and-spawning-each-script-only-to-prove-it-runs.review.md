# Review: task 214 (human review, by the orchestrator at the user's instruction)

## Changed
- Tests: worker-prune-docker-180, session-end-resumable-159, epics-cli, session-name-hook, per-session-state, epic-boundary-cli, channel-guard-install, landing-192 (review3 and repo-config merged into landing-192 / landing-192-r7), landing-guards-182-qa2.
- Source seam: src/core/worker-prune.ts (runPrune, injected docker runner), exported through the maestro-worker-runtime plugin entry; plugin libs rebuilt, plugin 0.16.6 -> 0.16.7, runtimeVersion and .claude/scripts mirrors refreshed.
- apps/maestro/CLAUDE.md: measured suite time.

## Did
- @test: all of the above. @reviewer: could not run (its tools are REPL and Poll only); the user allowed a human review for this test-only task.

## Deviations from the ticket
- Wall time only 79.8 s -> about 75 s in the container (summed 533.7 s -> 490 s); the ticket's 190 s baseline was a host figure.
- landing-192 merge is partial (review3, repo-config); 182 and 173 families, install, pr-record-193, sandbox-allow-script untouched.
- ESRCH from the storybook project not reproduced (project exits 0); the only kill site is in addon-vitest watch mode.
- 6 tests deleted (user allowed dropping minor slow tests): saved-copy report (moved to r7), 2 abort-failure tests (covered by r7), 2 ignored-file overflow tests (minor), 1 qa2 duplicate.
- channel-guard stdio is piped in the test, which quiets an expected missing-module trace; it is not a source change.

## Verified
- Commit verified: uncommitted worktree changes on 26dce68abd98b6331b9a0cc06c4bee375ca8499c (task-214); full `just verify` green in the container and on the host (3 tasks successful, 1m33s).
- Checked by hand: the session_end test still asserts reason, origin and ts; r7 still asserts both abort-failure cases; prune 10.7 s -> 2.0 s, session-end 29.4 s -> 3.3 s, parity 44/44.

## Proposed commit (stop: commit)
Files: every path in `git status --short` of the worktree (21 modified or deleted files plus the new apps/maestro/src/core/worker-prune.ts), none outside the task.

Message:
```
test(maestro): cut the unit suite's wall time by testing logic in-process (task 214)

Prune and session-end decisions are tested in-process (new runPrune seam with an injected docker runner),
with one or two spawned runs per script. landing-192 review3 and repo-config merged per subject, lock-wait
tests use a short timeout, apps/maestro/CLAUDE.md states the measured time. Plugin 0.16.7, runtime mirrors refreshed.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>
```

## Proposed merge (stop: merge)
Merge task-214 (tip 731f845f7f5d29f8dce5ed40acbe775b3fe0acc5) into the default branch with `maestro-task-status.cjs merge`, run on the host (a container cannot merge). It merges with --no-ff, removes the worktree, deletes the branch, then runs verify on the merged result. Rebase was skipped in the container, so the host merge integrates newer commits.
