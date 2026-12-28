# Report r378: 421-the-stale-plugin-refresh-test-passes-inside-claude-code-s-sandbox.md

- Task: 421-the-stale-plugin-refresh-test-passes-inside-claude-code-s-sandbox.md
- Written: 2026-12-28T13:46:42.379Z
- From session: token-saving-421

Outcome: done. Task 421, branch task-421, commit 452e2ca7923694556316c34e5becbf51417de60b (base 4549010093065658972313892051a650a92bf2c2).

- Change: apps/maestro/test/core/refresh-runtime-script.test.ts, staleCopy() copies the plugin with a filter that skips only plugins/maestro/.mcp.json, with a comment saying why (sandbox EPERM). Copy stays in node_modules/.cache. No assertion, skip, plugin file or version changed.
- Run on that code (in the Docker worker, NOT inside Claude Code's sandbox): pnpm --filter maestro exec vitest run --project unit test/core/refresh-runtime-script.test.ts: 11 passed, 0 failed; just typecheck: passed; just lint-file on the file: passed. Standalone copy check: 153 of 154 files copied, .mcp.json absent.
- full verification left to the landing (tested run in the merge turn).
- Criterion 3: met in Docker; the worker is not in Claude Code's sandbox. Criterion 4 (host check in a sandboxed session: test file passes, just verify green, SANDBOX SKIPS 22) left to the manager.
- Assumption confirmed by the test passing: installer and hook-delivery check do not need .mcp.json (no plugins/maestro/scripts file names it).
- Workflow: Tests (@test, @reviewer SUCCESS, @scribe no doc change). No handoff issues.
- Gap: no test asserts .mcp.json is left out of the copy.
- Commit note: git printed "Unable to create .../.git/packed-refs.lock: Read-only file system" during commit; the commit and branch ref are in place (task-421 = 452e2ca7923694556316c34e5becbf51417de60b).
- Sandbox-skipped-tests rule: file not covered, no extra test line needed.
- Post-mortem: clean session, none.
