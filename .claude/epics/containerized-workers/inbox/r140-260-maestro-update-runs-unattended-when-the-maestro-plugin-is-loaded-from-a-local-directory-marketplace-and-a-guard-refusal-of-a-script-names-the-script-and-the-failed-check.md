# Report r140: 260-maestro-update-runs-unattended-when-the-maestro-plugin-is-loaded-from-a-local-directory-marketplace-and-a-guard-refusal-of-a-script-names-the-script-and-the-failed-check.md

- Task: 260-maestro-update-runs-unattended-when-the-maestro-plugin-is-loaded-from-a-local-directory-marketplace-and-a-guard-refusal-of-a-script-names-the-script-and-the-failed-check.md
- Written: 2026-12-07T19:09:55.651Z
- From session: containerized-workers-260

Approval request: commit stop for task 260, HEAD before commit 6cb24f42b29242c1ea12be723a8ae5eb4fd7c514 (work is uncommitted in /Users/samueldaigle/Documents/gits/maestro-task-260, branch task-260). Review file: /Users/samueldaigle/Documents/gits/maestro/.claude/maestro-tasks/260-maestro-update-runs-unattended-when-the-maestro-plugin-is-loaded-from-a-local-directory-marketplace-and-a-guard-refusal-of-a-script-names-the-script-and-the-failed-check.review.md

Verified: parity test passes after the host refresh (44 passed); just verify exits 0 (313 files, 6123 passed, 14 expected fail, 6 skipped; lint, check, typecheck clean). Turbo replayed the full test run from before the 0.16.36 bump, because plugin.json is not a turbo input; the parity test ran fresh after the bump and passed.

Proposed commit message:
fix(guard): trust shipped scripts run from a local-directory marketplace source folder and name the failed check on a script refusal (task 260)

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

Files staged, by path: .claude/maestro.json, .claude/scripts/lib/maestro-epic.cjs, .claude/scripts/maestro-approval-guard.cjs, .claude/skills/maestro-architecture/SKILL.md, .claude/skills/maestro-architecture/sub-concepts/hooks.md, apps/maestro/src/core/approval-guard.ts, apps/maestro/src/core/plugin-entries/maestro-epic.ts, plugins/maestro/.claude-plugin/plugin.json (0.16.36), plugins/maestro/scripts/lib/maestro-epic.cjs, plugins/maestro/scripts/maestro-approval-guard.js, scribe-output/maestro-architecture.ast.json, apps/maestro/test/core/approval-guard-260.test.ts, apps/maestro/test/core/approval-guard-260-hook.test.ts.

Acceptance criterion 4 (unattended /maestro-update run) stays PENDING: the user's run after the merge. Not an approval stop item otherwise: no scope change, no agent, skill or workflow change, no security finding.
