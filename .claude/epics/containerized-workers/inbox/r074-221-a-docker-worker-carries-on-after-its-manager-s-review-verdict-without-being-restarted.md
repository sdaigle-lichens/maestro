# Report r074: 221-a-docker-worker-carries-on-after-its-manager-s-review-verdict-without-being-restarted.md

- Task: 221-a-docker-worker-carries-on-after-its-manager-s-review-verdict-without-being-restarted.md
- Written: 2026-12-04T18:27:12.549Z
- From session: containerized-workers-221

Outcome: done

Task 221-a-docker-worker-carries-on-after-its-manager-s-review-verdict-without-being-restarted.md is committed on task-221 as 10d2bb7a7db4bfc96716355d2481c76eaf097528.

Verified on that commit: just verify exit 0 (lint, check, typecheck, test): 281 files, 5630 passed, 14 expected fail, 6 skipped, 0 failed; parity test 44 of 44.

What changed: a host review-verdict and a host merge type a [manager message] line into a Docker worker's recorded herdr pane (worker-delivery.ts) and print whether it was delivered or why not; merge also marks the matching merge-request report acknowledged. A container with a stale state.json writes only new files (inbox pointers, epic .verdicts/) and review-verdict there only confirms the host's verdict; the stale-stamp guard is unchanged. done checks only the finishing task's own file; a non-done report on a done task needs no findable commit; watcher lines name the report type, task and stop and say to run reports; the maestro-manager skill carries the re-read rule; the guard narrowing and the two-escalations bug are fixed. Plugin 0.16.10, libs regenerated and mirrored, concept skills maestro-architecture 1.68 and plugin-libs-parity 3.25 updated.

Live Docker check (host steps, not runnable in a container): 1. pnpm refresh:runtime is already done in this worktree; run it again in the main checkout after merge. 2. Start a Docker worker on a small task in an epic with herdr running. 3. From the manager session run review-verdict for that task and confirm the worker's pane shows a [manager message] line without a restart and that the worker's review-verdict confirms it without writing state.json. 4. Merge the task and confirm the worker's pane shows the merge outcome and that the merge-request report no longer lists as waiting.

Known gaps: an early merge refusal before the task file is known is not typed into the pane; the task-queue skill's epics sub-concept may need the same 221 update; the approval guard's quoted-word pattern over-blocks a REPL snippet that names the epic CLI and quotes the manager-only word (the safe side); one session guard blocked the worker's test writes, so the manager wrote six of the new test files.
