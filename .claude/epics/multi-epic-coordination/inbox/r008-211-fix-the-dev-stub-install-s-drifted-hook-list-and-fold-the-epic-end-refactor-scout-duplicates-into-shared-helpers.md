# Report r008: 211-fix-the-dev-stub-install-s-drifted-hook-list-and-fold-the-epic-end-refactor-scout-duplicates-into-shared-helpers.md

- Task: 211-fix-the-dev-stub-install-s-drifted-hook-list-and-fold-the-epic-end-refactor-scout-duplicates-into-shared-helpers.md
- Written: 2026-12-02T00:04:12.925Z
- From session: multi-epic-coordination-211

Done report: task 211, commit 882ef7d2e73d7b4e8841fc5b2c9594313c96d441 on task-211.

Outcome: the dev-stub install's hook list now derives from a new pure module (core/hook-registrations.ts) shared with install.ts; the 4 missing hooks (session-heartbeat, channel-write-guard, approval-guard, human-review-gate) are back, and test/renderer/dev-stub-install-hooks.test.ts fails if they diverge. Shared helpers replace the confirmed scout duplicates (hook-removal loop, permission rules, realpath, safe write, isInside, closeTask/deleteTask tail, tasks folder constant, ConfigSlice/SaveInput, skill-name constants in core/text.ts with the pin tests removed, seed successChain/conditionEdger, approval-guard text gathering, report-card SyncLines). plugin.json 0.16.1 -> 0.16.2; libs and mirrors regenerated.

Verification (host, worktree, on the same tree as the commit): just verify green; pnpm refresh:runtime run; parity test 44/44. Full suite on the host: 254 files all passed, 4957 tests (4938 passed, 14 expected fail, 5 skipped).
Before (main): 253 files, 4956 tests, 103.89s (861.77s summed). After: 254 files, 4957 tests, 107.91s (889.66s summed). The suite did NOT get faster: +1 file and +1 test (the divergence test and helper tests outweighed the removed pin tests).

Skipped: shellQuote (out of scope); one predicate across all of install.ts (hasHook/updateHookMatchers differ from removal); judgeCommand/landingShell shell-branch walk (differs on piped input); linearWorkflow reusing columnNodes (builds skill: nodes).

Merge: rebase skipped in the container. 210 merges first; at merge time this task rebases, rebuilds the libs and takes the next plugin patch. Merge runs on the host.
