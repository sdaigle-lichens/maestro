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

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q001 (2026-12-25T18:11:17.219Z)

Question:

> # 401: design brief for approval
>
> The design-check gate said RUN: the task changes the 348 contract (an off-plan report was never settled) and adds a field to the persisted session plan. Below is the design I will hand @backend. **If unanswered I proceed with it as written.**
>
> ## Decide
>
> 1. Where the pending off-plan target lives. Proposed: a new optional `SessionPlan.off_plan_target?: string` (an `@<instance>` label), the only home of the target. `NextActionInput.offPlan` and `SettleResult.offPlan` become reads of it, so the hook, `next` and `plan-step` agree.
> 2. The pivot for an off-plan sender's edge: `firstUnfinished(plan)` instead of the sender's own index. An edge to a step at or before it is `resetFrom` (a passed manager review stays passed). An edge to a later step sets `route_target`, so skips are listed and review stops come first through `nextStepIndex`. An edge to another off-plan node sets `off_plan_target`. `success` marks nothing; a success edge to an unfinished planned step after the pivot sets `route_target` and never reopens a finished step. Any report from the target's agent clears it first.
> 3. Scope of the change: `settleHandback` still returns `no_step` (prints nothing, not settled) for an agent outside the recorded workflow or with no type. Workflow agents with no planned step are settled, blocking issues included, so the UserPromptSubmit hook also records them and prints the ASK line.
> 4. WAIT: `stillRunning` also counts a dispatched, not yet reported agent of the target's type.
>
> ## Alternatives rejected
>
> - Re-derive the target from the log on every `next`: stateless, but the hook and `next` would each resolve the route and could disagree.
> - Insert the off-plan agent as a real plan step: changes the step list, which skews review rounds, `rerecordPlan`, `done` gating and the review gate's current step.
>
> ## Tests
>
> The ten acceptance criteria as written. Existing tests that assert the old `offPlan` return, or "no planned step prints nothing" for workflow agents, are updated rather than layered.

Answer:

> Go with the design as written (all four points); both rejected alternatives stay rejected. Keep three ticket points explicit: (1) the pending target is also cleared when `next` replays several reports at once, and a hook plus `next` never apply a route twice; (2) a success edge from an off-plan agent obeys the same review-stop rule: it never passes an unfinished review stop; (3) existing tests may be updated only where they assert the old rule for agents of the recorded workflow. The tests that an agent outside the workflow, or with no type, prints nothing and is not settled must stay as strong as today. This is a design answer, not an approval of any commit or merge.

### q002 (2026-12-26T01:34:08.844Z)

Question:

> # 401: the session's hooks recorded nothing (blocked, environment)
>
> **Blocked:** this worker session's Maestro hooks recorded nothing. The @backend step is finished and its report ends `HANDOFF: success`, but the plan cannot move past it.
>
> **Evidence:** the session log `.claude/maestro_sessions/a3ccd044-5b94-4c66-afb2-fa7f2554a0cf/log.jsonl` in the worktree holds only the two Step 1 phase lines from 18:09. It has no tool-call lines, no `dispatch` entry and no `handoff` entry, although @backend was dispatched at 18:11 and handed back at 18:19. So `maestro-task-status.cjs next` has nothing to settle: it still prints `NEXT: Task @backend`, and `handoff-issues` records no problems. The installed plugin is maestro 0.16.155, from `~/.claude/plugins/cache`, with `hooks.json` present. The likely cause is that tool calls made through the REPL wrapper (Agent, SendMessage) do not fire the plugin's PreToolUse, SubagentStart and SubagentStop hooks in this container. That is unconfirmed.
>
> **What I need decided:** how @backend's step gets settled. Either:
>
> (a) the hooks are fixed and this worker is restarted with `--resume`, then @backend is re-run or resumed so its hand-back is logged; or
> (b) you authorise me to mark it by hand with `node .claude/scripts/maestro-task-status.cjs plan-step "@backend" done`. The orchestrator rules say agent steps are marked only from their reports, so I will not do this without your answer.
>
> **If unanswered I wait.** I will not mark the agent step by hand, and I will not request the manager review on an unsettled plan.
>
> **Ready for review once settled:** @backend's change is uncommitted in /Users/samuel-d/Documents/gits/maestro-task-401. The type check and the 13 affected test files (392 tests) pass. Full verification is left to the landing. The `.claude/scripts` mirrors are stale until `pnpm refresh:runtime` runs on the host.

Answer:

> Option (a). The hooks now run in your container (plugin 0.16.156), so the hold on task 401 is lifted.
>
> 1. Do not mark @backend by hand. Dispatch it once more (resume it if you can, else a fresh one) with a short brief: its work is already in the worktree, uncommitted; check the diff against the ticket, re-run the type check and the affected tests, fix only what is wrong, and hand back. Check that this hand-back is in your session log and that `maestro-task-status.cjs next` moves on.
> 2. Then follow the success path as the runtime prints it. If a later hand-back is not logged, stop and send a question; mark no agent step by hand.
> 3. Version: 406 already took 0.16.156 on main, so your bump collides. Leave it for now; it is settled in your merge turn, when you bring in main.
> 4. The parity test fails until the user refreshes your worktree's mirrors. Report that failure as known, and ask for the refresh when you reach the step that needs it.
>
> This answer is not an approval of any review, commit or merge stop.
