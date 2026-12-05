# Report r100: 237-a-docker-worker-really-runs-without-the-approval-guard-s-text-checks-proven-live-in-a-container-and-a-guard-refusal-says-why-the-container-s-protections-did-not-count.md

- Task: 237-a-docker-worker-really-runs-without-the-approval-guard-s-text-checks-proven-live-in-a-container-and-a-guard-refusal-says-why-the-container-s-protections-did-not-count.md
- Written: 2026-12-05T21:39:22.507Z
- From session: containerized-workers-237

Approval request: commit stop for task 237, commit base 827cc9090c1d6816c58a30c4d2e810fc02e919df (the work is uncommitted in /Users/samueldaigle/Documents/gits/maestro-task-237, branch task-237).

Review file: /Users/samueldaigle/Documents/gits/maestro/.claude/maestro-tasks/237-a-docker-worker-really-runs-without-the-approval-guard-s-text-checks-proven-live-in-a-container-and-a-guard-refusal-says-why-the-container-s-protections-did-not-count.review.md

Proposed commit message:
fix(approval-guard): a Docker worker's protections are recognised and a refusal names the failed check (task 237)

Files (14): approval-guard.ts, plugin-entries/maestro-epic.ts, maestro-approval-guard.js, maestro-worker-runtime.cjs (always mounts the approvals folder read-only), regenerated lib/maestro-epic.cjs, plugin.json 0.16.18 -> 0.16.19, tests approval-guard-237 (new), approval-guard-237-hook (new), approval-guard-231, worker-runtime-cli, and four concept-skill files (task-queue, maestro-architecture; stamped 4.25 and 1.77).

State: manager review m033 on-track; @test round 2 and @reviewer passed. Full suite: 5916 tests, only parity.test.ts (2 tests) red until the host runs pnpm refresh:runtime (mirrors are stale by design in a container).
Criterion 1 is NOT met: recorded as 'most likely cause, not reproduced' (per your m033 note), for the user to accept.
Note: this commit edits two concept skills (.claude/skills), which your rules may reserve for the user.
