# Question q015: 273-the-docker-worker-image-provides-git-2-42-or-later-and-the-extra-node-versions-a-project-declares-so-a-project-s-suite-can-be-green-in-the-container.md

- Task: 273-the-docker-worker-image-provides-git-2-42-or-later-and-the-extra-node-versions-a-project-declares-so-a-project-s-suite-can-be-green-in-the-container.md
- Question file: /tmp/claude-1000/q273b.md
- Written: 2026-12-08T20:54:37.689Z
- From session: containerized-workers-273

Task 273, @test finished with the label "HANDOFF: test -> backend", which matches no condition edge of workflow Backend (handoff-issues: NO ROUTE). Its content is a defect report: the new QA file apps/maestro/test/core/worker-image-273-qa.test.ts has 4 failing tests:
 D1 diffTagInputs truncates the toolchain JSON at 120 chars, so a node/rust/apt change can be missing from the stale-image message (criterion "a stale image names what changed").
 D2 parseWorkerImage refuses {node: null} (and apt: null) though the backend grammar says null node is the empty list.
Payload: .claude/channels/task-273/backend/test.1.md.

Candidate edge: "FAIL: backend code (a test exposes a defect)" -> resume @backend (its agent_id is resumable) with the tester's payload. The other edges (same defectClass as previous rounds; refactor) do not fit: this is round 1.
Please confirm I may route it as FAIL: backend code, or say otherwise. I will not route until you answer.
