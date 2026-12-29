# 436 commit request

## Proposed commit (branch task-436, on 58e84130)
```
fix(maestro): keep the manager page's open question correct and never type into an open menu (task 436)

- One rule for whether a question is still open, shared by the rail badge and the page: a typed reply or a free-text menu answer closes it, a listed option or a dismissed menu never does
- A session-scoped memory (manager-question-memory.ts) keeps the newest question when getSessionMessages returns an older view after a channel event; bounded early re-read
- Reply and pick refuse on a menu, an unjudgeable or unreadable screen, and a changed pane or session; a pick also refuses on a pending AskUserQuestion or a non-waiting herdr status
- managers-rail skill documents the rules, the remaining window and the accepted limits
```

## Files (staged by path)
- .claude/skills/guard-design/guarded-files.txt
- apps/maestro/.claude/skills/managers-rail/SKILL.md
- apps/maestro/src/core/contracts.ts
- apps/maestro/src/core/manager-menu.ts
- apps/maestro/src/core/manager-page.ts
- apps/maestro/src/core/managers-live-updates.ts
- apps/maestro/src/core/managers.ts
- apps/maestro/src/main/managers-rail.ts
- apps/maestro/src/renderer/src/components/manager-question-options.tsx
- apps/maestro/src/renderer/src/routes/manager.$key.tsx
- apps/maestro/src/renderer/src/utils/manager-page.ts
- apps/maestro/test/core/managers-435.test.ts
- apps/maestro/test/core/managers.test.ts
- apps/maestro/src/core/manager-question-memory.ts
- apps/maestro/test/core/fixtures/436-samples.json
- apps/maestro/test/core/manager-actions-436.test.ts
- apps/maestro/test/core/manager-cold-436.test.ts
- apps/maestro/test/core/manager-question-436.test.ts
- apps/maestro/test/core/manager-screens-436.ts
- apps/maestro/test/core/managers-live-updates-436.test.ts
- apps/maestro/test/renderer/manager-page-436.test.ts

## Needs the user (manager_approval rule 3)
It changes two skill files: `apps/maestro/.claude/skills/managers-rail/SKILL.md` (the ticket asks for this update) and `.claude/skills/guard-design/guarded-files.txt` (adds the new guarded module `manager-question-memory.ts`).

## Verified
On the uncommitted tree over 58e84130: `just typecheck` ok; the affected vitest files (9 files, 345 passed); `just lint` (with the secret scan and the plugin version check) ok; `just check` ok. The cold review covered every guarded change, including the round-2 fix. Full verification left to the landing.

## Deviations (accepted at m011)
- Options are also disabled for an unanswered menu question in the transcript.
- A reply never reads the transcript: the screen check alone decides it.
- `guarded-files.txt` edited for the new module.
- `contracts.ts` (3,035 lines) not split: only its docs and reason lists changed.
- A numbered-list draft (`❯ 1. …`) is refused as a menu (the safe direction).

## Assumed, not captured
- Idle screen after a numbered pick, idle with a numbered question, approval and permission menus under a question (hand-built or reused from task 269).
- No input box is drawn while a menu is open.
- herdr's status while an approval menu is open.
- A resumed session with an unanswered menu.
- The cause of the older view (how the reader picks the end of the parent chain): reproduced, not traced.

## Untested
- The `managers-rail.ts` main-process wiring of the early re-read (Electron only).
- A refused pick's notice is never cleared while the page stays open (minor).
