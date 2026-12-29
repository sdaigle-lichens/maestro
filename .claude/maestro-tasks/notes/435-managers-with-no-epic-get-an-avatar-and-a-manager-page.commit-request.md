# 435 commit request

Commit on task-435 over base e82e2fe9a9b81ee6b49420ed6cc0dea701443e02. Full verification left to the landing (the tested run of the merge turn).

## Message
```
feat(maestro): give managers with no epic an avatar and a manager page (task 435)

Live sessions recorded as the manager of lone tasks, or whose stored role is
manager, now get one avatar per session, keyed <main root>#session:<sid>, and
a working manager page (reply, pick, menu answers, completions, focus, review
file). Epic managers are unchanged. The managers-rail skill describes the rule.
```

## Files (staged by path)
- pps/maestro/.claude/skills/managers-rail/SKILL.md
- apps/maestro/src/core/contracts.ts
- apps/maestro/src/core/manager-completions.ts
- apps/maestro/src/core/manager-page.ts
- apps/maestro/src/core/managers.ts
- apps/maestro/src/main/managers-rail.ts
- apps/maestro/src/renderer/src/components/manager-reply-box.tsx
- apps/maestro/src/renderer/src/components/managers-rail.tsx
- apps/maestro/src/renderer/src/routes/manager.$key.tsx
- apps/maestro/src/renderer/src/utils/manager-page.ts
- apps/maestro/src/renderer/src/utils/managers.ts
- apps/maestro/src/renderer/src/utils/reply-box.ts
- apps/maestro/src/shared/ipc.ts
- apps/maestro/test/renderer/managers-rail-267.test.ts
- apps/maestro/test/core/managers-435.test.ts
- apps/maestro/test/renderer/managers-rail-435.test.ts

## Verified on the uncommitted tree
- just typecheck: pass
- vitest, 10 manager files: 363/363 pass (managers-435: 24 tests)
- just check: pass; just lint (ESLint, secret scan, plugin version): pass
- cold review (guarded manager-page.ts): SUCCESS; reviewer: SUCCESS
- full verification left to the landing

## Needs the user's answer
- The commit includes a skill change: apps/maestro/.claude/skills/managers-rail/SKILL.md (the ticket requires it).

## Known gaps
- The route component has no render test (no jsdom).
- A worker could write a stored manager role in its worktree and get an avatar. It would receive only what the user types or clicks. Accepted per the ticket's rule.
- Main's 434 (2d02a546) is taken in at the merge turn.
