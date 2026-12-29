# 434 manager review, round 1

## Goal
An open plain question reads as a normal chat message in an info style (no amber). Its numbered options show once, as a pick list above the reply box, and return to the message after it is answered.

## Deviations
None reported by @frontend.

## Decisions
- Info style: the theme's existing primary-colour tokens. No new colour or theme system. Not yet checked by eye in light or dark mode.
- Which text to show is decided by new pure helpers in utils/manager-page.ts (testable without a component).
- The 'Open question' heading is removed. The question text shows above the box only when its message is not among the page's entries.
- managers-rail SKILL.md is left to the scribe step.

## Touches
- apps/maestro/src/renderer/src/routes/manager.$key.tsx
- apps/maestro/src/renderer/src/components/manager-question-options.tsx
- apps/maestro/src/renderer/src/utils/manager-page.ts
No core, IPC or plugin file.

## Sibling impact
Renderer-only change to the manager page. Approval/permission menus, blocked section and rail badges are untouched by design.

## Questions
None.

## Commit request

Proposed commit on task-434 (current HEAD 90f2cae, uncommitted work staged by path):

Files:
- apps/maestro/.claude/skills/managers-rail/SKILL.md (skill doc update)
- apps/maestro/src/renderer/src/components/manager-question-options.tsx
- apps/maestro/src/renderer/src/routes/manager.$key.tsx
- apps/maestro/src/renderer/src/utils/manager-page.ts
- apps/maestro/test/renderer/manager-page-434.test.ts (new)

Message:

```
feat(maestro): show a manager's open question as a normal chat message (434)

The pinned plain question now reads as a conversation message in an info
style (primary tokens, no amber), with its numbered options left out while
they sit as a pick list above the reply box. The 'Open question' heading and
repeated text are gone; the text shows above the box only when its message is
not among the page's entries. The full text returns once the question is no
longer pinned. Selected option uses a distinct highlight shade.

Renderer only: pure helpers in utils/manager-page.ts with light unit tests
(manager-page-434.test.ts); managers-rail skill updated. No core or plugin
change.

Task: 434-a-manager-s-question-reads-as-a-normal-chat-message-with-only-its-answer-options-above-the-reply-box.md
```

Ran on the uncommitted tree: `just typecheck` passed; vitest on manager-page-434/268/menu-269/plain-questions-266 passed 59/59; lint-file and prettier clean. Review round 1 FAIL (invisible option highlight) was fixed and re-reviewed: PASS. Full verification left to the landing.
Note: the change includes a skill file (managers-rail SKILL.md), so it may need the user's answer.
