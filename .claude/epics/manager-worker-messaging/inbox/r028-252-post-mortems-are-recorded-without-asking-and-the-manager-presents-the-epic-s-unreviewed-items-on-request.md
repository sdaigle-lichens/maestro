# Report r028: 252-post-mortems-are-recorded-without-asking-and-the-manager-presents-the-epic-s-unreviewed-items-on-request.md

- Task: 252-post-mortems-are-recorded-without-asking-and-the-manager-presents-the-epic-s-unreviewed-items-on-request.md
- Written: 2026-12-12T16:38:52.175Z
- From session: manager-worker-messaging-252

Approval request: commit stop for 252-post-mortems-are-recorded-without-asking-and-the-manager-presents-the-epic-s-unreviewed-items-on-request.md, completing the rebase onto 57716a4998e5cea66fe34107770250c2d0aba150 (HEAD now 57716a49; the rebased commit is staged, not yet created).

Proposed message: feat(epics): record post-mortem items per epic without asking (task 252) — same message as the approved 6a25ce84, rebased onto 288; plugin version 0.16.55.

Resolved conflicts: plugins/maestro/scripts/maestro-epic.cjs (both 288's merge-turn/suite-failed and 252's post-mortem-* commands), generated lib rebuilt from merged TS (just plugin-libs), mirrors and runtimeVersion by the host refresh, concept skills stamped task-queue 4.42 / maestro-architecture 1.98, ast.json re-extracted and applied. 20 files staged.
Only targeted tests ran after the rebase: post-mortem-items-252.test.ts + parity.test.ts, 56 passed. No full suite yet; `tested --base 57716a49` runs once after this commit.
