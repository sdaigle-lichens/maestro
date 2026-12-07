# Report r109: 241-when-the-approval-guard-refuses-a-session-that-is-not-the-epic-s-recorded-manager-the-refusal-names-both-names-and-tells-it-to-ask-the-user-before-running-set-manager.md

- Task: 241-when-the-approval-guard-refuses-a-session-that-is-not-the-epic-s-recorded-manager-the-refusal-names-both-names-and-tells-it-to-ask-the-user-before-running-set-manager.md
- Written: 2026-12-07T01:01:47.864Z
- From session: containerized-workers-241

Approval request: commit stop for task 241-when-the-approval-guard-refuses-a-session-that-is-not-the-epic-s-recorded-manager-the-refusal-names-both-names-and-tells-it-to-ask-the-user-before-running-set-manager.md (second request, after the host refresh)

Verified on HEAD 684df05 plus the uncommitted work: parity.test.ts 44/44 pass; full `just verify` exit 0 (lint, check, typecheck, test: 309 files, 6054 passed, 14 expected fail, 6 skipped).
One fix since the first request: session-name-hook.test.ts pinned the old maestro-manager rename wording; I updated the pin to "a renamed manager asks the user to confirm, then re-runs `set-manager <slug>` to update it".

Proposed message:
feat(guard): a renamed manager refused by the approval guard sees both names and is told to ask the user before set-manager (task 241)

Final file list:
 M .claude/maestro.json
 M .claude/scripts/lib/maestro-epic.cjs
 M .claude/scripts/maestro-approval-guard.cjs
 M .claude/scripts/maestro-epic.cjs
 M .claude/skills/maestro-architecture/SKILL.md
 M .claude/skills/task-queue/SKILL.md
 M .claude/skills/task-queue/sub-concepts/epics.md
 M apps/maestro/src/core/approval-guard.ts
 M apps/maestro/src/core/plugin-entries/maestro-epic.ts
 M apps/maestro/test/core/session-name-hook.test.ts
 M plugins/maestro/.claude-plugin/plugin.json
 M plugins/maestro/scripts/lib/maestro-epic.cjs
 M plugins/maestro/scripts/maestro-approval-guard.js
 M plugins/maestro/scripts/maestro-epic.cjs
 M plugins/maestro/skills/maestro-manager/SKILL.md
 M scribe-output/maestro-architecture.ast.json
 M scribe-output/task-queue.ast.json
?? apps/maestro/test/core/approval-guard-241.test.ts
