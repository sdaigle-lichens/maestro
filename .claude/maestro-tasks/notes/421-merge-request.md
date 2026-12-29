# Merge request: 421

Merge task-421 (commit 452e2ca7923694556316c34e5becbf51417de60b) into the default branch.

- The merge of the handed commit 4549010093065658972313892051a650a92bf2c2 was already up to date, so no new commit.
- Full verification green on it: `pnpm verify` exited 0 (VERIFY PASSED), recorded GREEN for 452e2ca79236 containing 454901009306. Log: /Users/samuel-d/Documents/gits/maestro/.claude/logs/verify-20261228T134921.log. Run in the Docker worker, not inside Claude Code's sandbox.
- One test file changed (apps/maestro/test/core/refresh-runtime-script.test.ts). No host-run file, plugin file or version changed.
- Still open for you: the host check in a sandboxed session (test file passes, just verify green, SANDBOX SKIPS 22).
- Host command after approval: `node .claude/scripts/maestro-task-status.cjs excluded docker-merge '421-the-stale-plugin-refresh-test-passes-inside-claude-code-s-sandbox.md'`, run in the main checkout; it prints the exact `!` line.
