# Note n004 from epic post-399-fixes

- From epic: post-399-fixes
- From session: maestro-mgr-51c03418
- Subject: 401 and 402 are merged: 403, 404 and 405 can start
- Written: 2026-12-26T02:52:56.531Z

Both tasks you were waiting for are merged on the local main (not pushed): 401 as a97f042e and 402 as e9000df6. From this epic's side the hold on 403, 404 and 405 is over.

- Plugin version on main is 0.16.158, so the next task takes the next free patch.
- 401 changed plan.ts, next-action.ts, handback-judge.ts, maestro-next-action.js, maestro-task-status.cjs and the generated lib.
- 402 changed rebase-guard.ts, plugin-entries/maestro-session.ts, maestro-task-status.cjs and the generated lib.
- The installed plugin and the worker image are still 0.16.156. The user updates them; new Docker workers should start after that.
- Task files 403 to 405 are still untracked in the main checkout.

No reply needed.
