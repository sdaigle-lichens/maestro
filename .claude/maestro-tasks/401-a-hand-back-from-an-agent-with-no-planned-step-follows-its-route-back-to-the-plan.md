# A hand-back from an agent with no planned step follows its route back to the plan

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

When a workflow agent that has no step on the session's plan hands back with a label that names one of its own edges in the recorded workflow, the runtime follows that edge, as it does for a planned agent, and remembers where the work went until that agent reports. This is a change to the runtime's source code, with tests, rebuilt generated libraries, refreshed mirrors, a plugin patch version bump, and the documentation of the rule.

Today the report is ignored. In task 399 (workflow Tests: @test, @reviewer, @scribe) the reviewer's FAIL sent the work to @backend, which is reached only through a condition edge and so has no planned step. The action line said "off the plan: its own report routes back". But @backend's report, "HANDOFF: backend fix applied; re-run the tests", an exact edge to @test, printed no action line, and `next` named @reviewer. The orchestrator had to reopen @test by hand; otherwise the fix would have gone to review without a new test run. Confirmed by replaying the three hand-backs in memory on the current code: the settle step returns `no_step` for @backend and the next action is `NEXT: Task @reviewer`.

Two agents of the Backend workflow have the same defect (read from the code, not replayed): @refactor, and @reviewer--cold-review, reached only through a condition edge of the manager review. The second is the more serious: its FAIL to @backend on guard, approval or hook code is ignored and `next` names @test, so a blocking finding can be passed over.

The same sequence also goes wrong one hand-back earlier (read from the code): the off-plan target is only a return value of the call that settles the run. Once the hook has settled the reviewer's FAIL to @backend, a later `next` or `plan-step` prints `NEXT: Task @reviewer`, and no WAIT is printed while @backend works, because the running check considers only agents with a planned step.

Wanted behaviour for an agent that is a node of the recorded workflow but has no planned step:
- An edge to a planned step at or before the first unfinished step resets the plan from it, with the same rules as a loop-back from a planned agent (a passed manager review stays passed). An edge to a step after the first unfinished one is a forward route, as for a planned agent: the passed-over steps are listed as skips, never past an unfinished review stop. Either way the target is the next action, except when an unfinished review stop comes first.
- An edge to another agent with no planned step gives that agent as the next action, as today for a planned sender.
- A pending off-plan target, whoever sent the work there, is kept in the session's plan until that agent reports. Until then `next` names that agent, or prints WAIT while it runs. Its report clears the target, also when `next` replays several reports at once.
- A blocking hand-off problem (a label with no route, a missing payload, a blocked verdict) is settled and shown as an ASK line by the UserPromptSubmit hook too; today only the stop hook records it.
- The run is settled once, so the hook and the `next` command together never apply the route twice.
- `HANDOFF: success` marks no step, settles the run and prints the plan's next action. If the agent has a success edge to an unfinished planned step, that step is the next action, under the same review-stop rule; a success edge never reopens a finished step.

Task 348 decided on purpose that a report with no planned step prints nothing and is not settled. That rule stays for agents that are not part of the recorded workflow, and for agents with no type; only agents of the workflow change. Update the passages of the maestro-architecture skill that state the rule, and describe the kept off-plan target with the rest of the session state.

## Acceptance criteria

- [ ] A test replays the task 399 sequence on the Tests workflow (@test success, @reviewer FAIL to @backend, @backend "backend fix applied; re-run the tests"): the plan is reset from @test and the next action names @test.
- [ ] The same result is reached through the UserPromptSubmit hook and through the `next` command, and using both applies the route only once.
- [ ] After the hook settles a FAIL to an agent with no planned step, `next` names that agent, or prints WAIT while it runs; once that agent has reported, the kept target is gone.
- [ ] Backend workflow: a cold-review FAIL to @backend resets from @backend, keeps the manager review passed and names @backend; a cold-review success names @test.
- [ ] Backend workflow: a reviewer FAIL to @refactor, then @refactor's edge to @scribe, names @scribe and lists @reviewer as skipped.
- [ ] A test covers an agent with no planned step whose edge leads to another agent with no planned step.
- [ ] A label with no route from an agent of the workflow with no planned step is shown as an ASK line, tested through the UserPromptSubmit hook with no stop hook run before it; with both hooks, in either order, exactly one record is left.
- [ ] An agent that is not in the recorded workflow, or has no type, still prints nothing and is not settled.
- [ ] The maestro-architecture skill states the new rule wherever it described the old one, and its session-state page describes the kept off-plan target.
- [ ] The generated libraries are rebuilt, the parity test passes after the runtime refresh, and the maestro plugin's patch version is bumped once.

## Touched surfaces

- apps/maestro/src/core/next-action.ts
- apps/maestro/src/core/plan.ts
- apps/maestro/src/core/types.ts (the session plan)
- plugins/maestro/scripts/maestro-next-action.js and maestro-task-status.cjs (the `next` and `plan-step` commands)
- apps/maestro/test/core/ (the existing next-action or plan tests)
- .claude/skills/maestro-architecture/SKILL.md, sub-concepts/hooks.md and sub-concepts/session-state.md
- plugins/maestro/scripts/lib/ and the .claude/scripts mirrors (generated; the user runs the refresh)
- plugins/maestro/.claude-plugin/plugin.json (version)

## Blocked by

None — can start immediately
