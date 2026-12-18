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
