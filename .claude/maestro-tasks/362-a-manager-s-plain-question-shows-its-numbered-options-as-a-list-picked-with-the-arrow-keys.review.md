# 362 — manager review, round 1 (direction brief)

## Goal
The open marked `[maestro-question]` on the manager page shows its numbered options as a pick list (Up/Down highlight, Enter or click picks), sending `<number>. <option text>` through the existing manager reply path. No parsable options → plain text, as today.

## Deviations
- None from the ticket's scope. App-only, no plugin change, no version bump.
- The question text still shows in full above the list, so the options appear twice (in the text and in the list). Left as is; the ticket does not say.

## Decisions
- Parser `markedQuestionOptions(text)` in core/managers.ts, beside `openQuestionIndex`: reads text after the marker; a run starts at `1.` and continues on consecutive numbers; indented lines continue an option; blank lines inside a run are skipped; an unindented prose line or a code fence ends a run; fenced lists are ignored; the LAST run of 2+ options wins (so a body list before the options is passed over); none → `[]`.
- Not parsed (fall back to plain text): `1)` and lettered options, single-option lists.
- Payload: `ManagerPinnedQuestion.options: {number, text, reply}` (reply = `<number>. <text>`), built in core so the renderer only sends `option.reply`.
- List keys are handled on the focused list element only (no window listener), so arrows in the reply box never move the highlight. Up/Down clamp, no wrap. The list is disabled while the manager can't take a reply (same reason shown); a refusal at send time shows the typed reply's message.

## Touches
- core: managers.ts, manager-page.ts, contracts.ts; shared/ipc.ts (type re-export)
- renderer: routes/manager.$key.tsx, new components/manager-question-options.tsx, utils/manager-page.ts (pure key-state helpers)
- test: managers.test.ts (two expectations gain `options: []`)

## Sibling impact
- The live-updates task merges after this one and rebases onto the new `options` field of the pinned-question payload.
- 269's approval/permission menu buttons are untouched.

## Questions
- Is showing the options twice (in the question text and in the list) acceptable, or should the list replace the options in the displayed text?
