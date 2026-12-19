# Report r141: 361-a-sender-s-later-round-writes-its-own-numbered-message-file-so-an-earlier-round-s-file-is-never-overwritten.md

- Task: 361-a-sender-s-later-round-writes-its-own-numbered-message-file-so-an-earlier-round-s-file-is-never-overwritten.md
- Written: 2026-12-19T01:50:00.102Z
- From session: token-saving-361

# 361 red suite in the merge turn

Merged 301b6c4291fabf601d5e5272c9a243fb3f20b5ff into task-361 with no conflict: merge commit 377213aeb69521ae78227d71cf6fa4eda963cc2f (commit approval at 20191f76).
Ran: maestro-task-status.cjs tested --base 301b6c42 (pnpm verify). Result: RED, recorded. 1 file failed of 472. 66 tests failed, 10378 passed.
Log: /Users/samueldaigle/Documents/gits/maestro/.claude/logs/verify-20261219T014948.log

All 66 failures are in apps/maestro/test/core/context-size-300.test.ts (SubagentStart size matrix), at line 91: "missing payload file for test -> reviewer: expected ... to contain 'reviewer/test.1.md'". The injected route text now names a round-2 file (e.g. backend/test.2.md), because the fixture session has a plan with a loop-back count. 361's per-round naming does that on purpose.

Classification: the worker's change broke a test (not on the default branch; 301b6c42 touches no channel code). The test asserts the exact name .1.md, which F2 says no reader should compute. The fix is to make the test's expected name follow the round (e.g. use roundFileName / match <sender>.<n>.md); no production change is expected. It is missed by the affected-test runs because the file was not in the affected set.

Proposed: one fix attempt by me (test-only edit to context-size-300.test.ts through @test), then the affected tests and tested again. Waiting for your routing; nothing approved.
