# Report r117: 258-a-docker-worker-asks-once-for-pnpm-refresh-runtime-naming-its-own-worktree-before-its-commit-stop-so-the-commit-request-arrives-green.md

- Task: 258-a-docker-worker-asks-once-for-pnpm-refresh-runtime-naming-its-own-worktree-before-its-commit-stop-so-the-commit-request-arrives-green.md
- Written: 2026-12-07T03:31:30.609Z
- From session: containerized-workers-258

# Done report: task 258

Outcome: all three parts done on branch task-258, commit b7d58be (on base 5f15ded). Plugin 0.16.30.
Verified: just verify green on that tree (310 files, 6076 passed, 14 expected fail, 6 skipped, 0 failed); parity test 44 passed after the host ran refresh:runtime for this worktree.

Findings:
- Part 1/2: the Docker refresh request is now `pnpm --dir <worktree> refresh:runtime`, asked once before the commit stop, via the manager under manager approval or the worker's own pane, then parity + full verify, then the green commit request. Live instruction path is prose in the orchestrator template and land-the-task skill (worker resolves its worktree with git rev-parse --show-toplevel). refreshRuntimeWords in worker-runtime.ts has no production caller (none before this task either); the task text's "injected by the worker runtime" is slightly inaccurate. It takes an optional worktree.
- Part 3 applied: the merge wait is waitForLocks in apps/maestro/src/core/landing.ts. It names the holder from code-graph's JSON lock (kind, pid, startedAt, concepts); bare-token or malformed locks leave the message unchanged.
- @scribe corrected two task-queue sub-concept lines (epics.md, landing.md).
- Post-mortem: the backend agent and the reviewer ended without a payload file; I wrote them. I dispatched @scribe before writing the reviewer payload once; sent it to the agent afterwards.

Suggested ticket changes: none.
