# Report r049: 338-maestro-workflows-drop-or-script-steps-the-model-does-not-need-to-take.md

- Task: 338-maestro-workflows-drop-or-script-steps-the-model-does-not-need-to-take.md
- Written: 2026-12-18T02:06:30.700Z
- From session: token-saving-338

# New task request from 338 (deferred candidates + post-run check)

Task 338's candidate list (/Users/samueldaigle/Documents/gits/maestro-task-338/.claude/maestro-tasks/notes/338-candidates.md, merged with 338) was decided by the user on 2026-12-18. The user asks for ONE follow-up task, to be run after the manager-sidebar epic's open tasks are done (so blockedBy those tasks, and by 338):

1. Evaluate the post-mortems (and session logs where available) of the tasks run after 338 landed, chiefly the manager-sidebar epic, for snags caused by 338's relay changes: P0 pane checks on deliverToWorker, #7 reports inlining entry bodies, 1a approval-request --file, 4a approval-request without the prior approval-check under manager_approval, 4b approve/approval-escalate typing the pane line, 1c manager trusts the recording hook's accepted line, #3 review-verdict --note, #5 no ack reply for done reports, O1 fresh `of` instead of the approval check outside an epic, #2 the worker-question hook files the question itself. Confirm the manager-worker flow still works and each deciding session still received what it decides.
2. Re-evaluate the deferred candidates and cut more if the evidence supports it:
   - 1b: the human-review recording hook types "answer recorded, run approval-check" into a Docker worker's pane (needs P0, an isolation.test.ts spawn allow-list entry, a test that a rejection never types "approved").
   - #6: drop a host worker's second-path SendMessage while a doorbell heartbeat (watch_epic test event recorded in epic state) is fresh.
   - O2: the `excluded <id>` print-then-run pairs (the printed path depends on the installed plugin).
   - O4: `handoff-issues` after every subagent (needs a probe that SubagentStop output reaches the orchestrator).
   - O5: automatic `plan-step <label> done` on a success HANDOFF (must never mark a FAIL or interim stop).
Same rules as 338: ranked candidate list first, user approval, then build; patch version bump.
