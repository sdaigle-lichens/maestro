# Report r073: 346-the-backend-workflow-runs-a-cold-review-of-guard-approval-and-hook-changes-before-tests-are-written.md

- Task: 346-the-backend-workflow-runs-a-cold-review-of-guard-approval-and-hook-changes-before-tests-are-written.md
- Written: 2026-12-18T13:12:34.396Z
- From session: token-saving-346

# 346 merge turn: suite RED

**Commit:** a1765cffa04e0b4c046588e5bfa8a14a8ab07791 (task-346), the merge of handed b8065485 into bb648a3b. `tested` recorded RED.

**What was run:** `node .claude/scripts/maestro-task-status.cjs tested … --base b8065485` (pnpm verify). Result: 1 failed | 446 passed test files; 1 failed | 9902 passed tests. Log: /Users/samueldaigle/Documents/gits/maestro/.claude/logs/verify-20261218T131218.log

**The failure:** `apps/maestro/test/core/report-reconcile-344.test.ts:310`: `expect(PINNED_COMMANDS_MIN_VERSION).toBe(pluginVersion())`. Task 344 set `PINNED_COMMANDS_MIN_VERSION = "0.16.118"` (protected-plugin.ts:97), the version that first ships the pinned commands, and pinned it equal to the plugin version. The merge turn's required patch bump (0.16.118 → 0.16.119, project version rule) breaks that equality. The 346 change itself is not involved.

**Merge resolution (for the record):** conflicts only in the maestro-architecture SKILL.md stamp (took main's) and two scribe-output graphs (regenerated with code-graph extract + apply). `just plugin-libs` changed nothing more; typecheck green.

**Options (my recommendation first):**
1. Loosen the 344 test to "the floor is not newer than the plugin version" (`compareRuntimeVersions(pluginVersion(), PINNED_COMMANDS_MIN_VERSION) !== "older"`). The floor stays 0.16.118, the version that ships the commands. This changes another task's test, so per the routing table it goes to the user.
2. Raise `PINNED_COMMANDS_MIN_VERSION` to 0.16.119. That keeps the test as is, but users on 0.16.118 would be told to update for no reason, and every later bump breaks the test again.

Nothing is fixed or rerun; I wait for the answer. No merge approval requested.
