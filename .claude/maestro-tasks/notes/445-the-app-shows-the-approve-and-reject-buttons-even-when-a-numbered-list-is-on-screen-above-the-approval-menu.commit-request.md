# 445 — commit request

Commit on task-445 (base c23552d4e0ad83416e0582f76bb8276064e22936, HEAD before commit c23552d4e0ad83416e0582f76bb8276064e22936).

## Message
fix(manager-page): show Approve/Reject for approval menus under idle or done and with lists above (task 445)

## Files (staged by path)
- claude/skills/guard-design/SKILL.md
- .claude/skills/workers-and-landing/sub-concepts/manager-page.md
- apps/maestro/.claude/skills/managers-rail/SKILL.md
- apps/maestro/src/core/contracts.ts
- apps/maestro/src/core/manager-menu.ts
- apps/maestro/src/core/manager-page.ts
- apps/maestro/src/core/managers.ts
- apps/maestro/src/renderer/src/components/manager-reply-box.tsx
- apps/maestro/src/renderer/src/routes/manager.$key.tsx
- apps/maestro/src/renderer/src/utils/manager-page.ts
- apps/maestro/src/renderer/src/utils/managers.ts
- apps/maestro/test/core/manager-menu-269.test.ts
- apps/maestro/test/core/manager-page-269.test.ts
- apps/maestro/test/core/managers-435.test.ts
- apps/maestro/test/renderer/manager-menu-269.test.ts
- apps/maestro/test/renderer/manager-page-view-440.test.ts
- apps/maestro/test/renderer/managers-rail-267.test.ts
- apps/maestro/test/renderer/managers-rail-435.test.ts
- scribe-output/guard-design.ast.json
- scribe-output/workers-and-landing.ast.json
- apps/maestro/test/core/manager-approval-445.test.ts
- apps/maestro/test/core/manager-screens-445.ts
- apps/maestro/test/renderer/manager-approval-445.test.ts

## Verified
- `just affected-tests` on tree b799b8ed (commit c23552d4e0ad83416e0582f76bb8276064e22936 + these changes, untracked included): 443 files, 11016 passed, 0 failed, 21 skipped. Typecheck, check, lint pass. Scribe edits are markdown + scribe-output only (formatted, extract/apply exit 0).
- Full verification left to the landing (tested run in the merge turn).

## Reviews
- Manager review on-track (m016). Cold review (guarded manager-menu.ts, manager-page.ts): success. Reviewer: success.

## Findings / deviations
- Replay: recording 1 (done) stopped by status alone; recording 2 (idle) stopped by status, and as blocked by the two "1." lines. Both now give Approve=1/Reject=2.
- Older fixtures changed to the real layout: manager-menu-269, managers-435 (lacked Ask block, footer, closing rule); manager-page-269 idle test now uses an empty transcript (445 tests cover idle with a marked question). Reply/pick tests, 436 fixtures, permission tests unmodified.
- Known limit: permission prompts stay blocked-only, whole screen (needs a real recording with herdr status).
- managers.ts <-> manager-menu.ts import each other (function-level use only; accepted by both reviews). Minor: managers.ts:951 hard-codes idle/done instead of WAITING_STATUSES.
- Touches .claude/skills/** (guard-design, workers-and-landing sub-concept) and apps/maestro/.claude/skills/managers-rail: a skills change, needs the user's answer per manager_approval rule 3.
- Hand checks for the user: pending question present in the transcript while the menu is open; with a manager's numbered question on screen, Approve/Reject show in the app and a pick is recorded.
- No plugins/ change: no version bump.
