# The guard list sends a change to the code-built plan through the cold review

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Task 348 moved the orchestrator's plan into code: apps/maestro/src/core/plan.ts, apps/maestro/src/core/next-action.ts, plugins/maestro/scripts/maestro-next-action.js and plugins/maestro/scripts/maestro-set-session-workflow.cjs now write the session plan that the review gates read (the human-review gate takes its current step from that plan). None of them is on the guard-design guarded-files list, so a change to them skips the cold review silently. Add the four to .claude/skills/guard-design/guarded-files.txt under one comment giving that reason. Decide for apps/maestro/src/core/handback-judge.ts and apps/maestro/src/core/success-path.ts: list each, or add it to the file's 'Deliberately left out' block with a one-line reason, as handback-gate.ts is treated there. Add a test case to the guard-diff-check tests showing that a diff touching plan.ts selects the cold review. Project files and a test only: no plugin change, no version bump, no refresh.

## Acceptance criteria

- [ ] plan.ts, next-action.ts, maestro-next-action.js and maestro-set-session-workflow.cjs are listed in guarded-files.txt under a comment saying they write the plan the review gates read
- [ ] handback-judge.ts and success-path.ts are each either listed or in the 'Deliberately left out' block with a reason
- [ ] A guard-diff-check test proves that a diff touching plan.ts selects the cold review, and the affected tests are green

## Touched surfaces

- .claude/skills/guard-design/guarded-files.txt
- apps/maestro/test/core/guard-diff-check.test.ts
- parallel OK with 350 and with the refresh:runtime settings task: no shared file, no version bump

## Blocked by

None — can start immediately

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q017 (2026-12-18T21:02:34.507Z)

Question:

> # 352: @backend's hand-back reads as an unrouted label
>
> **What needs deciding:** whether to take @backend's success edge (on to the manager review) although the hook recorded its label as `HANDOFF: success</result>`.
>
> **What happened:** @backend finished with verdict SUCCESS and a final line of exactly `HANDOFF: success`. The hook reads the label from the task-notification wrapper, so `</result>` is appended and no edge matches. I resumed @backend once for a clean line. It gave exactly `HANDOFF: success` again, and the hook still recorded `success</result>`. This is a parsing artifact, not a defect in the work.
>
> **Work done (uncommitted, worktree task-352):** six plan writers added to guarded-files.txt under a comment naming task 348: plan.ts, next-action.ts, handback-judge.ts, success-path.ts, maestro-next-action.js and maestro-set-session-workflow.cjs. handback-judge.ts and success-path.ts are listed, not left out: handbackRoute moves the plan, and successPathSteps supplies its steps. One new guard-diff-check test proves a plan.ts diff selects cold-review. guard-diff-check.test.ts is green (14 of 14), and the type check passes.
>
> **If unanswered, I would:** treat the label as `success`, mark @backend done and go on to the manager review stop.
>
> **Options:**
> - Take the success edge: the work proceeds. The hook parser bug is left for a follow-up task.
> - Stop: the task waits until the hook's label parsing is fixed.

Answer:

> Take the success edge: read the label as success, mark @backend done and go on to the manager review stop. The trailing </result> is the known parser bug from post-mortem p035; task 357 (blocked on this task) fixes it, so do not stop for it and do not file a follow-up. Note in your done report how many times it forced manual routing.
