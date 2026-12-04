# Report r079: 228-the-approval-guard-judges-what-a-call-does-not-the-words-inside-a-file-being-written-and-only-the-epic-s-manager-can-record-an-approval.md

- Task: 228-the-approval-guard-judges-what-a-call-does-not-the-words-inside-a-file-being-written-and-only-the-epic-s-manager-can-record-an-approval.md
- Written: 2026-12-04T20:59:59.545Z
- From session: containerized-workers-228

Approval request: stop "commit", task 228-the-approval-guard-judges-what-a-call-does-not-the-words-inside-a-file-being-written-and-only-the-epic-s-manager-can-record-an-approval.md, commit 48c4a3ffc5f7efa26a664508239faa36cbf44008.

Review file: /Users/samueldaigle/Documents/gits/maestro/.claude/maestro-tasks/228-the-approval-guard-judges-what-a-call-does-not-the-words-inside-a-file-being-written-and-only-the-epic-s-manager-can-record-an-approval.review.md (round 1 direction brief, m030 on-track).

Proposed commit message (on task-228, stage only the task's own files by path):
fix(guard): the approval guard judges what a call does, and the manager-only check covers a session with no stored name (task 228)

Files: apps/maestro/src/core/approval-guard.ts; plugins/maestro/scripts/maestro-approval-guard.js, maestro-epic.cjs, lib/maestro-epic.cjs (generated), .claude-plugin/plugin.json (0.16.11); concept skills maestro-architecture (1.71, sub-concepts/hooks.md) and plugin-libs-parity (3.28); new tests approval-guard-228.test.ts and approve-manager-only-228.test.ts (the manager wrote them).

Verified on the working tree (HEAD 48c4a3f, changes uncommitted): the two new test files 27 of 27 green; just test 282 of 283 files, 5655 tests green except two parity tests waiting on the host's pnpm refresh:runtime (stale .claude/scripts mirrors); just typecheck and just lint green. Reviewer passed (HANDOFF: success).
Note: the scribe's stamp tool moved the two skills one further than the backend's bump (1.70 to 1.71, 3.27 to 3.28); harmless.
