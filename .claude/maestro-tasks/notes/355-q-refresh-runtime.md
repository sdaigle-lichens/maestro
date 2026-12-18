# Task 355 — host refresh:runtime needed before the commit

All workflow steps are done (backend, manager review, cold review, test, reviewer, scribe). The plugin change regenerated lib bundles; the `.claude/scripts` mirrors are read-only in this container, so parity.test.ts fails only on the mirror check until the host refreshes.

**Please have the user run on the HOST, exactly:**

```
! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-355 refresh:runtime
```

Then reply that it ran. I will re-run the parity test and the affected tests, and only then file the commit approval request.

If unanswered I keep waiting (no commit without the refresh).
