# Commit request: 449

Commit: on task-449, on top of 195bfbf5f21f344d06ce96caf219f6dec9f0f09c (worker base). Nothing is committed yet; this asks to commit the working tree below.

## Message
```
feat(maestro): show when each chat row was said; collapse terminal screen during approval (449)

Manager, worker and other-session chat rows carry the transcript's recorded
time (tools row: first call's), shown as the time today or date and time
otherwise, full date on hover; no recorded time shows none. On the manager
page the raw terminal screen starts collapsed behind "Show terminal screen"
while Approve/Reject are shown; it stays open for a permission prompt.

Task: .claude/maestro-tasks/449-every-chat-row-shows-when-it-was-said-and-the-terminal-screen-starts-collapsed-while-approve-and-reject-are-shown.md
```

## Files (staged by path)
- .claude/skills/workers-and-landing/sub-concepts/manager-page.md
- apps/maestro/.claude/skills/managers-rail/SKILL.md
- apps/maestro/src/core/contracts.ts
- apps/maestro/src/core/manager-page.ts
- apps/maestro/src/core/worker-conversation.ts
- apps/maestro/src/renderer/src/components/manager-chat.tsx
- apps/maestro/src/renderer/src/components/worker-chat.tsx
- apps/maestro/src/renderer/src/routes/manager.$key.tsx
- apps/maestro/src/renderer/src/utils/manager-page-view.ts
- apps/maestro/test/core/manager-page-449.test.ts
- apps/maestro/test/renderer/row-times-449.test.ts

## Checks
- `just typecheck` passed. `just lint` passed.
- `just affected-tests` passed: 446 files, 11012 passed, 0 failed, 21 skipped. Tree 0cf6e7c1 = this code plus a stray file that has since been deleted. The skill docs were edited after that run.
- 24 of the 28 new tests fail on the base (negative control).
- Full verification left to the landing (the merge turn's `tested` run).

## Steps
- @backend, @frontend, manager review (m018, on-track), cold review (no blockers; its one low finding, a dangling aria-controls, is fixed), @test, @reviewer (SUCCESS), @scribe.

## Needs the user
- The change edits two skills: apps/maestro/.claude/skills/managers-rail/SKILL.md and .claude/skills/workers-and-landing/sub-concepts/manager-page.md. Under the approval rules a skill change needs the user's answer, and the task file says commit and merge stops go to the user.

## Open doubts
- No test clicks the collapse toggle (no jsdom, and the route exports nothing). The reviewer read the code and accepted it. The helper that decides the collapse is tested.
- The SDK type does not declare `timestamp`. A test through the real SDK reader guards it.
- Plugin libs are unchanged, so no plugin.json bump is needed. Version rule: any change under plugins/<name>/ bumps its plugin.json; this task changes nothing there.
