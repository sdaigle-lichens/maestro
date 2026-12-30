# Report r078: 451-two-status-commands-at-once-can-t-corrupt-the-session-file-and-an-unreadable-one-is-reported.md

- Task: 451-two-status-commands-at-once-can-t-corrupt-the-session-file-and-an-unreadable-one-is-reported.md
- Written: 2026-12-30T23:19:06.604Z
- From session: manager-sidebar-451

Red suite after merge turn: 451-two-status-commands-at-once-can-t-corrupt-the-session-file-and-an-unreadable-one-is-reported.md
Commit: 095bbf0821fb (task-451 = 37b6fcfb merged with a3635e4491ba7ebda38d9c01e301224f3512904a, clean merge, no conflict). Plugin version 0.16.189 (base 0.16.188); parity.test.ts 44/44 on the merged tree.
Ran: `node .claude/scripts/maestro-task-status.cjs tested 451-… --base a3635e4491ba7ebda38d9c01e301224f3512904a` → `pnpm verify` exit 1, recorded RED. Log: /Users/samuel-d/Documents/gits/maestro/.claude/logs/verify-20261230T231846.log
Result: 584/584 test files passed, 13436 passed, 13 expected fail, 22 skipped; 1 unhandled error, no failing test:
  [vitest-pool] Failed to start forks worker for apps/maestro/test/renderer/managers-rail-448-dom.test.ts — Cannot find package 'jsdom' (ERR_MODULE_NOT_FOUND).
Cause (environment, not 451 code): jsdom 31.3.0 was added to apps/maestro/package.json and pnpm-lock.yaml by 448 (cf073870), which came in with the merge. This worktree's node_modules was installed before the merge (host's `pnpm install --frozen-lockfile`, q008) and has no jsdom (node_modules/.pnpm has no jsdom@*).
Proposed fix: run on the HOST `! pnpm --dir /Users/samuel-d/Documents/gits/maestro-task-451 install --frozen-lockfile`, then I rerun `tested --base a3635e4…` once. No code change; I change nothing and ask for no approval until it is green.
