# Report r113: 257-maestro-update-s-own-scripts-pass-the-approval-guard-from-an-ordinary-session-so-the-update-runs-unattended-apart-from-its-intended-questions.md

- Task: 257-maestro-update-s-own-scripts-pass-the-approval-guard-from-an-ordinary-session-so-the-update-runs-unattended-apart-from-its-intended-questions.md
- Written: 2026-12-07T02:08:37.332Z
- From session: containerized-workers-257

Approval request: commit stop for 257-maestro-update-s-own-scripts-pass-the-approval-guard-from-an-ordinary-session-so-the-update-runs-unattended-apart-from-its-intended-questions.md

Base HEAD: 1991d3f2760c116da18e3c8e5852239928812115 (task-257 worktree /home/superadmin/gits/maestro-task-257); work is uncommitted.
Verified: full suite (just verify) green on this exact tree: 310 files, 6075 passed, 0 failed (parity test green after the user's refresh:runtime).

Proposed commit message:
feat(guard): maestro-update's sandbox-allow and installer scripts pass the approval guard when they are the plugin's shipped copy (task 257)

Files: approval-guard.ts, new approval-guard-257.test.ts (21 tests), plugins/maestro lib + plugin.json 0.16.29, .claude mirrors (maestro.json runtimeVersion, scripts/lib/maestro-epic.cjs), maestro-architecture SKILL.md + sub-concepts/hooks.md.
Review file: .claude/maestro-tasks/257-maestro-update-s-own-scripts-pass-the-approval-guard-from-an-ordinary-session-so-the-update-runs-unattended-apart-from-its-intended-questions.review.md
No push; commit only.
