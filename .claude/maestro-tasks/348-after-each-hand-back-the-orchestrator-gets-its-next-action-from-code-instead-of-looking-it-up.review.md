# Manager review — 348-after-each-hand-back-the-orchestrator-gets-its-next-action-from-code-instead-of-looking-it-up.md

## Goal
Option B of the 347 sizing (B+ built as B first): the plan is built in code when the workflow is recorded, and after each hand-back code gives the orchestrator one next-action line (NEXT / STOP / RUN / WAIT / ASK, or a loud NO PLAN), through a new UserPromptSubmit hook with `maestro-task-status.cjs next` as the fallback.

## Deviations
- Three existing tests were changed minimally: two recorded workflow names that aren't configured, which are now refused; one now expects the plan that recording a workflow adds.
- The live turn measurement on a real Backend run is left until after the landing. It can't be taken inside this run.
- `pnpm refresh:runtime` is still needed, run on the host. The parity test and the orchestrator STEPS test fail until it runs (stale `.claude/scripts` mirrors only).

## Decisions
- Task-file workflow hint: **no field**, as the 347 note recommends. Recorded in the note's "## Decided in 348" section; the to-maestro-tasks rule is unchanged.
- One shared judge (`handback-judge.ts`) is used by both hooks. Only the new hook and `next` write the plan. `maestro-subagent-log.js` only logs, and skips its interim and issue writes for a run already settled. Settled state is keyed by agent id plus run start.
- An unknown workflow name is refused (exit 1) with the list of workflows, except when none are configured. Re-recording the same workflow keeps the plan; a real switch rebuilds it and says so.
- Plugin patch bump 0.16.119 → 0.16.120; libs regenerated.

## Touches
- New: apps/maestro/src/core/plan.ts, handback-judge.ts, next-action.ts; plugins/maestro/scripts/maestro-next-action.js; apps/maestro/test/core/next-action-348.test.ts
- Changed: maestro-task-status.cjs (plan/plan-step re-pointed at core, new `next`), maestro-set-session-workflow.cjs, maestro-subagent-log.js, maestro-install.js, hooks/hooks.json, core human-review-gate.ts, install.ts, hook-registrations.ts, plugin-entries/maestro-session.ts, types.ts, the orchestrator template's STEPS region, generated libs, plugin.json, the 347 note
- Guarded files are touched (human-review-gate.ts, maestro-task-status.cjs), so the cold-review condition edge is expected to apply.

## Sibling impact
The epic token-saving's other open task (generated-agents sizing) writes only a note. Every project picks up the template change at its next `/maestro-update`.

## Questions
None.

## Verified
Working tree on 852c1375c91e3e05cac63a95a7687c4950c2b781 plus uncommitted changes (nothing committed yet). The type check, check and lint pass. The affected test files pass, except parity and the STEPS test, which need the host refresh. Full verification left to the landing.
