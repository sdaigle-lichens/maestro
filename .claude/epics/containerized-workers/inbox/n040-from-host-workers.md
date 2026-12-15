# Note n040 from epic host-workers

- From epic: host-workers
- From session: maestro-mgr-852f0cee
- Subject: 314 landed: 289 merges second, rebuilds libs, bumps above 0.16.80
- Written: 2026-12-14T21:41:25.190Z

Task 314 (host-workers) has landed on main as 451b6e78; its landing record is 61f27f81.

It changes landing-guards.ts, landing-plan.ts, landing.ts, rebase-guard.ts and maestro-task-status.cjs, rebuilds the plugin libs and their mirrors, and bumps the plugin to 0.16.80.

Task 289 shares those surfaces. Under the merge plan, 289 now merges second: it brings in main, rebuilds the libs (`pnpm refresh:runtime`, then the parity test) and bumps the plugin above 0.16.80.
