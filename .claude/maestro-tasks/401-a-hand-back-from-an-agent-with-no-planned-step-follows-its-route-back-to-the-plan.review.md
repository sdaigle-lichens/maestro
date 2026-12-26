# 401 manager review, round 1 (direction brief)

## Goal
A workflow agent with no planned step that hands back with a label naming one of its own edges is followed back into the plan, settled once, by both the UserPromptSubmit hook and `next`. Agents outside the recorded workflow, or with no type, stay unsettled and silent.

## Deviations
None from the ticket or the q001 design. Two process notes:
- The version bump to 0.16.156 collides with 406 on main; per q002 it is left as is and settled in the merge turn.
- @backend ran twice: the first hand-back (2026-12-25) was not logged because the hooks were broken. Per q002 it was re-dispatched. The second run changed nothing, and its hand-back settled the step.

## Decisions (as approved in q001, with the manager's three additions)
- `SessionPlan.off_plan_target` is the only home of a pending off-plan target. The hook, `next` and `plan-step` read it from the plan, and the old `offPlan` argument is removed.
- Routing starts at `firstUnfinished(plan)`:
  - An edge to a step at or before it resets the plan from there; a passed manager review stays passed.
  - An edge to a later step sets `route_target`, so skipped steps are listed and a review stop comes first.
  - An edge to another off-plan node sets `off_plan_target`.
- `success` marks nothing. A success edge only reaches an unfinished later step and never passes an unfinished review stop.
- WAIT while the target's agent runs. Any report from that agent clears the target first, a multi-report replay included. No route is applied twice.
- Blocking issues from such agents are settled too and shown as ASK, recorded once in every hook order.

## Touches
- apps/maestro/src/core: types.ts, plan.ts (advanceOffPlan, clearOffPlanTarget, rerecordPlan), next-action.ts (settleHandback), handback-judge.ts (isWorkflowAgent, successEdgeTarget).
- Plugin: scripts/maestro-next-action.js, scripts/maestro-task-status.cjs, the generated lib/maestro-session.cjs, and plugin.json.
- Tests: test/core/next-action-401.test.ts (new).
- Docs: .claude/skills/maestro-architecture SKILL.md, sub-concepts/hooks.md and sub-concepts/session-state.md.

## Sibling impact
- The host's .claude/scripts copies are stale until the user runs `pnpm refresh:runtime`. Until then parity.test.ts fails (known, 2 tests).
- 402 waits on this task.
- The session-plan shape gains one optional field; older session.json files still read.

## Questions
None.

Work: uncommitted in /Users/samuel-d/Documents/gits/maestro-task-401. Checks run: type check, lint, and the 19 affected test files: 411 passed, 2 failed (the known stale copies in parity.test.ts). Full verification left to the landing.
