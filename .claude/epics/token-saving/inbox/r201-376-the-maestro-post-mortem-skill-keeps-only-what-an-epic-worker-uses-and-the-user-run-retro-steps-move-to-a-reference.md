# Report r201: 376-the-maestro-post-mortem-skill-keeps-only-what-an-epic-worker-uses-and-the-user-run-retro-steps-move-to-a-reference.md

- Task: 376-the-maestro-post-mortem-skill-keeps-only-what-an-epic-worker-uses-and-the-user-run-retro-steps-move-to-a-reference.md
- Written: 2026-12-19T18:15:56.969Z
- From session: token-saving-376

Merge request: 376-the-maestro-post-mortem-skill-keeps-only-what-an-epic-worker-uses-and-the-user-run-retro-steps-move-to-a-reference.md

Commit: e3cdf2d92ef6a6231c2f2932690c24891b4768f8 on task-376. This is 41f2c3cc merged with the handed base 1b979797; the merge was clean.
Full verification: green. `tested --base 1b979797` ran `pnpm verify`, which exited 0 on e3cdf2d9 (log: .claude/logs/verify-20261219T181358.log).
Approvals: the commit stop is recorded for 41f2c3cc and the merge stop for e3cdf2d9.
Version rule: every change under plugins/maestro/ bumps plugin.json by patch. The branch has 0.16.135 against 0.16.134 on the base, which is already correct.

Run on the host, in /Users/samueldaigle/Documents/gits/maestro:
  node .claude/scripts/maestro-task-status.cjs excluded merge '376-the-maestro-post-mortem-skill-keeps-only-what-an-epic-worker-uses-and-the-user-run-retro-steps-move-to-a-reference.md'
It prints the exact `!` line to run. Please relay the VERIFY line it prints.
