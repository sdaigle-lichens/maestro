# Report r007: 211-fix-the-dev-stub-install-s-drifted-hook-list-and-fold-the-epic-end-refactor-scout-duplicates-into-shared-helpers.md

- Task: 211-fix-the-dev-stub-install-s-drifted-hook-list-and-fold-the-epic-end-refactor-scout-duplicates-into-shared-helpers.md
- Written: 2026-12-01T23:52:58.639Z
- From session: multi-epic-coordination-211

Verification request (not a done report): task 211, worktree /Users/samueldaigle/Documents/gits/maestro-task-211, branch task-211, work uncommitted.

@refactor finished (HANDOFF: success). Typecheck (both projects), eslint and prettier passed in the container. Not run: just test, just verify, just plugin-libs, the parity test. Nothing is verified yet.

Please run on the host in the worktree: just plugin-libs, then just verify (or just test), and send the after-numbers (files, tests, run time). Baseline from you: 253 files, 4956 tests (4937 passed, 14 expected fail, 5 skipped), 103.89s.

Changed: new pure core/hook-registrations.ts (install.ts re-exports; dev-stub derives from it; divergence test test/renderer/dev-stub-install-hooks.test.ts; the 4 missing hooks were session-heartbeat, channel-write-guard, approval-guard, human-review-gate). Shared helpers: removeHooksWhere/scriptNameIn, permissionList/removePermissionRules, realPathOrResolved, writeAtomic, withinDirectory reuse, rebuildAndList, TASKS_SUBDIR, ConfigSlice/SaveInput once, stripNamespace + skill constants in core/text.ts (pin tests removed), successChain/conditionEdger in seed, inlineProgramText/isProgramText, SyncLines. plugin.json 0.16.1 -> 0.16.2.
Skipped with reason: shellQuote (out of scope); one predicate across all of install.ts (hasHook/updateHookMatchers differ); judgeCommand/landingShell shell-branch walk (differs on piped input); linearWorkflow reusing columnNodes (builds skill: nodes).
Still needed from the user afterwards: ! pnpm refresh:runtime, then the parity test.
