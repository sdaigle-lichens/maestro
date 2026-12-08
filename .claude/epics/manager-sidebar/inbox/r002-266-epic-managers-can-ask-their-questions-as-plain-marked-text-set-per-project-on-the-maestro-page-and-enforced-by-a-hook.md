# Report r002: 266-epic-managers-can-ask-their-questions-as-plain-marked-text-set-per-project-on-the-maestro-page-and-enforced-by-a-hook.md

- Task: 266-epic-managers-can-ask-their-questions-as-plain-marked-text-set-per-project-on-the-maestro-page-and-enforced-by-a-hook.md
- Written: 2026-12-08T13:43:30.322Z
- From session: manager-sidebar-266

Outcome: task 266 done and committed on task-266 as db845d69 (feat(maestro): managers ask questions as plain marked text (266)).

Verified: commit db845d69 is the tree that was verified: host refresh:runtime ran, parity test green (44), just verify exit 0 (324 files, 6220 passed, 14 expected fail, 6 skipped), reviewer SUCCESS.

Findings: @test found the gate exempting unmarked commit/merge questions (classifyApprovalPrompt); fixed per m001 direction, so only the marked approval-escalation question (isEscalationQuestion) stays a menu. Marker is [maestro-question] in core/manager-question-gate.ts (267, 268 import it from there). plugin.json 0.16.39 -> 0.16.40 (patch); rebase skipped in the container, so whoever merges second among 212/213/217 rebases, rebuilds libs and re-bumps.

Post-mortem notes: the test agent's first hand-back was a bare "FAIL" (two edges matched) and its restated label lacked the HANDOFF: prefix; the backend agent's first hand-back carried no payload. Both were routed manually.

Suggested ticket changes: none.
