# Re-recording a plan with plan keeps the steps already finished

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Post-mortem item p038 (token-saving): adding the cold-review step with `maestro-task-status.cjs plan` rebuilt every step as pending, so the finished @backend step had to be re-marked done by hand. (p009 and p019, mark-task-done recorded as a plan step, are already fixed by 343: plan refuses that label; leave that unchanged.) When a plan is re-recorded, each step carries over the status of the matching step of the old plan: labels match in order, so a repeated label maps copy for copy, and any ambiguous match stays pending; a new label is pending; a label no longer in the list is dropped. A finished review stop (manager review, human review) placed after a newly inserted unfinished step goes back to pending, so a new step's work never lands without the review the gate exists to force. The plan's loop-back count is kept. A loop-back (`plan-step <label> pending`) still resets exactly as today. plan.ts is on the guarded list: the cold review is expected. Code changes in the plan core and the task-status entry, with tests, at most one sentence in the orchestrator template if it describes re-recording, a plugin.json patch bump, rebuilt plugin libs and refreshed .claude/scripts mirrors (a Docker worker hands the user `! pnpm --dir <worktree> refresh:runtime`).

## Acceptance criteria

- [ ] Re-recording with one inserted step keeps the earlier finished step done or skipped, and plan-show names the new step as next.
- [ ] Repeated labels match in order; an ambiguous match stays pending; a new label is pending; a removed label is dropped.
- [ ] A finished review stop after a newly inserted unfinished step goes back to pending.
- [ ] The plan's loop-back count is kept across a re-record.
- [ ] plan-step <label> pending still resets as before; plan still refuses mark-task-done; existing plan tests stay green.
- [ ] plugin.json patch bumped; libs rebuilt; parity test passes.

## Touched surfaces

- apps/maestro/src/core/plan.ts (guarded)
- apps/maestro/src/core/plugin-entries/ task-status entry (plan command)
- plugins/maestro/scripts/maestro-task-status.cjs (also touched by 350)
- plugins/maestro/templates/maestro/SKILL.md and the rendered orchestrator (at most one sentence)
- tests under apps/maestro/test/core/
- plugins/maestro/.claude-plugin/plugin.json (version)
- plugins/maestro/scripts/lib/*.cjs and .claude/scripts mirrors (generated)
- blocked by 350 (user, plan review F1); parallel OK with the A task (reviewer reads skills by path), merge order A then this task: this task rebases, re-bumps above A and reruns refresh:runtime

## Blocked by

- `350-a-renamed-fork-keeps-its-template-s-role-handoff-templates-and-report-format-and-a-project-agent-such-as-test-or-scribe-can-be-forked.md`

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q024 (2026-12-19T00:26:41.595Z)

Question:

> # 359: host refresh needed before the commit stop
>
> Plugin changes for 359 are complete (backend, cold review, test, reviewer, scribe all passed; plugin.json 0.16.125). The container cannot write .claude/scripts or the rendered orchestrator, so parity.test.ts fails 3 checks (mirrors and STEPS) until the host runs, exactly:
>
> ! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-359 refresh:runtime
>
> Need decided: please run (or relay to the user) that command and tell me when it has run. If unanswered I wait; I will not commit with parity red. After it runs I re-run the parity test and affected tests, then file the commit approval request.

Answer:

> The user ran pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-359 refresh:runtime on the host. Rerun the parity test and affected tests, then file the commit approval request.

### q026 (2026-12-19T00:46:36.613Z)

Question:

> # 359 merge turn: host refresh needed after the re-bump
>
> Merged 8a1b8197 into task-359 (93252cf4; conflicts only in the maestro-architecture skill stamp, set to 2.41, and its regenerated AST). Re-bumped plugins/maestro/.claude-plugin/plugin.json 0.16.125 -> 0.16.126 (358 also took 0.16.125). The container cannot refresh the mirrors; please run (or relay to the user) exactly:
>
> ! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-359 refresh:runtime
>
> and tell me when it has run. Then I re-run parity and the affected tests, request the commit approval for the bump, run `tested` and ask for the merge approval.

Answer:

> The user ran pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-359 refresh:runtime on the host. Rerun parity and the affected tests, then continue the merge turn.
