# Question q001: 401-a-hand-back-from-an-agent-with-no-planned-step-follows-its-route-back-to-the-plan.md

- Task: 401-a-hand-back-from-an-agent-with-no-planned-step-follows-its-route-back-to-the-plan.md
- Question file: .claude/maestro-tasks/notes/401-a-hand-back-from-an-agent-with-no-planned-step-follows-its-route-back-to-the-plan.question.md
- Written: 2026-12-25T18:11:05.360Z

# 401: design brief for approval

The design-check gate said RUN: the task changes the 348 contract (an off-plan report was never settled) and adds a field to the persisted session plan. Below is the design I will hand @backend. **If unanswered I proceed with it as written.**

## Decide

1. Where the pending off-plan target lives. Proposed: a new optional `SessionPlan.off_plan_target?: string` (an `@<instance>` label), the only home of the target. `NextActionInput.offPlan` and `SettleResult.offPlan` become reads of it, so the hook, `next` and `plan-step` agree.
2. The pivot for an off-plan sender's edge: `firstUnfinished(plan)` instead of the sender's own index. An edge to a step at or before it is `resetFrom` (a passed manager review stays passed). An edge to a later step sets `route_target`, so skips are listed and review stops come first through `nextStepIndex`. An edge to another off-plan node sets `off_plan_target`. `success` marks nothing; a success edge to an unfinished planned step after the pivot sets `route_target` and never reopens a finished step. Any report from the target's agent clears it first.
3. Scope of the change: `settleHandback` still returns `no_step` (prints nothing, not settled) for an agent outside the recorded workflow or with no type. Workflow agents with no planned step are settled, blocking issues included, so the UserPromptSubmit hook also records them and prints the ASK line.
4. WAIT: `stillRunning` also counts a dispatched, not yet reported agent of the target's type.

## Alternatives rejected

- Re-derive the target from the log on every `next`: stateless, but the hook and `next` would each resolve the route and could disagree.
- Insert the off-plan agent as a real plan step: changes the step list, which skews review rounds, `rerecordPlan`, `done` gating and the review gate's current step.

## Tests

The ten acceptance criteria as written. Existing tests that assert the old `offPlan` return, or "no planned step prints nothing" for workflow agents, are updated rather than layered.
