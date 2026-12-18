# Question q011: 346-the-backend-workflow-runs-a-cold-review-of-guard-approval-and-hook-changes-before-tests-are-written.md

- Task: 346-the-backend-workflow-runs-a-cold-review-of-guard-approval-and-hook-changes-before-tests-are-written.md
- Question file: .claude/maestro-tasks/notes/346-q-refresh-runtime.md
- Written: 2026-12-18T13:05:32.513Z
- From session: token-saving-346

# 346 — host refresh needed before the commit stop

All steps of the workflow are done (@backend, manager review, @test, @reviewer PASS on round 3, @scribe). The change touches plugin scripts and libs, so this worktree's `.claude/scripts` mirrors and the rendered orchestrator must be refreshed on the HOST (read-only in this container).

**Please have the user run, on the host:**

```
! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-346 refresh:runtime
```

and reply once it has run (with its output if it failed). I will then re-run the parity test and the affected tests, and only then send the commit request.

**If unanswered:** I wait; nothing is committed.
