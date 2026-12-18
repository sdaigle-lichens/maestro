# Question q017: 352-the-guard-list-sends-a-change-to-the-code-built-plan-through-the-cold-review.md

- Task: 352-the-guard-list-sends-a-change-to-the-code-built-plan-through-the-cold-review.md
- Question file: /tmp/claude-501/q-352-backend-handoff.md
- Written: 2026-12-18T21:02:26.203Z
- From session: token-saving-352

# 352: @backend's hand-back reads as an unrouted label

**What needs deciding:** whether to take @backend's success edge (on to the manager review) although the hook recorded its label as `HANDOFF: success</result>`.

**What happened:** @backend finished with verdict SUCCESS and a final line of exactly `HANDOFF: success`. The hook reads the label from the task-notification wrapper, so `</result>` is appended and no edge matches. I resumed @backend once for a clean line. It gave exactly `HANDOFF: success` again, and the hook still recorded `success</result>`. This is a parsing artifact, not a defect in the work.

**Work done (uncommitted, worktree task-352):** six plan writers added to guarded-files.txt under a comment naming task 348: plan.ts, next-action.ts, handback-judge.ts, success-path.ts, maestro-next-action.js and maestro-set-session-workflow.cjs. handback-judge.ts and success-path.ts are listed, not left out: handbackRoute moves the plan, and successPathSteps supplies its steps. One new guard-diff-check test proves a plan.ts diff selects cold-review. guard-diff-check.test.ts is green (14 of 14), and the type check passes.

**If unanswered, I would:** treat the label as `success`, mark @backend done and go on to the manager review stop.

**Options:**
- Take the success edge: the work proceeds. The hook parser bug is left for a follow-up task.
- Stop: the task waits until the hook's label parsing is fixed.
