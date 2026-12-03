# Report r061: 214-cut-the-unit-suite-s-wall-time-by-testing-logic-in-process-and-spawning-each-script-only-to-prove-it-runs.md

- Task: 214-cut-the-unit-suite-s-wall-time-by-testing-logic-in-process-and-spawning-each-script-only-to-prove-it-runs.md
- Written: 2026-12-03T19:56:38.082Z
- From session: containerized-workers-214

Task 214 done report.

Status: @test, @reviewer (accepted: the orchestrator's own review, accepted by the user and manager because the reviewer agent had no usable tools) and @scribe are done; the manager ran done on the host.

Commit: 731f845f7f5d29f8dce5ed40acbe775b3fe0acc5 on branch task-214 (base 26dce68abd98b6331b9a0cc06c4bee375ca8499c), committed after the recorded commit approval (r060). Rebase skipped (container); the host merge integrates newer commits.

Measured the same way (vitest run --project unit --reporter=json, container): before 5,038 tests, 79.8 s wall, 533.7 s summed; after 5,007 tests, about 75 s wall, 490 s summed. Count trace: -26 (session-end -30, prune +4), then -5 in the landing round. worker-prune-docker-180 10.7 s to 2.0 s; session-end-resumable-159 29.4 s to 3.3 s; epics-cli 20.2 s to 12.4 s. Plugin 0.16.7 (new seam src/core/worker-prune.ts), parity 44/44. apps/maestro/CLAUDE.md states the measured time.

Not met or partial:
- Wall time fell only about 80 s to 75 s in the container.
- landing-192 merge is partial (review3 and repo-config only); the 182 and 173 landing families, install, pr-record-193 and sandbox-allow-script are untouched.
- ESRCH was not reproduced (the storybook project exits 0); the only kill site is in addon-vitest watch mode.
- Six tests deleted with the user's go-ahead (list in the review file).
- Channel-guard missing-module trace is quieted by piping stderr in the test, not fixed in source.

Follow-up candidates: finish the landing-192, 182 and 173 merges, the three untouched files, ESRCH, the wall-time shortfall. Please also run the post-mortem from the manager session: the reviewer agent had only REPL and Poll and was refused by a hook; the @test agent ran out of room several times.

Pending: landing needs the user's answers for the human-review record (r058), the commit and the merge.
