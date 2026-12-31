# Question q010: 453-a-finished-reply-is-understood-the-first-time-and-agents-get-no-wasted-or-impossible-steps.md

- Task: 453-a-finished-reply-is-understood-the-first-time-and-agents-get-no-wasted-or-impossible-steps.md
- Question file: .claude/maestro-tasks/notes/453-a-finished-reply-is-understood-the-first-time-and-agents-get-no-wasted-or-impossible-steps.question.md
- Written: 2026-12-31T02:13:20.195Z
- From session: manager-sidebar-453

# 453: is plan.ts allowed for the Refactor-route fix?

Blocked: the cold re-review and the rest of the path, until this is decided.

Conflict: the ticket's Touched surfaces say "(no plan.ts)". The test agent found a defect. In the Refactor workflow, a cold review SUCCESS resumes @refactor instead of going to @test, because an off-plan step ignores its configured success edge. That breaks AC 8 ("its change reaches the tests"). The builder's fix is in apps/maestro/src/core/plan.ts (`advanceOffPlan`): when an off-plan step succeeds and its success edge targets an agent with no plan step, that agent becomes next. plan.ts is guarded, so it goes through a cold re-review.

Options:
A. Accept the plan.ts change as a needed deviation, to be named beyond the ticket in the commit request. My pick.
B. Reject it and move the fix elsewhere (next-action.ts or the workflow edges), so the builder reworks it.
C. Drop the AC 8 Refactor-to-test leg from this ticket and queue a follow-up.

If unanswered I would assume A and continue to the cold re-review.
