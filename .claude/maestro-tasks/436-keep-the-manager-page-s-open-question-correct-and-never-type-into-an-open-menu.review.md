# 436 manager review, round 1 (direction brief)

## Goal
The manager page and the rail badge use one rule for whether a question is still open. An older transcript view never closes, loses or reopens a question. Reply and pick never type into an open menu.

## Deviations
- Options are also disabled when the transcript holds an unanswered menu question of the manager (the ticket only names an unknown status and the manager working).
- A reply never reads the transcript: the only screen that lets a reply through (clearly no menu) is the ticket's own exception, so the read could not change the outcome. The pick still needs a fresh read.
- The frontend also edited `manager-question-options.tsx` (new `onRefused` prop), which was outside its brief. A refused pick's message now lives in the route, so it survives the reload.
- New module `manager-question-memory.ts` (the A2 memory), added to `guarded-files.txt` so it gets the cold review.
- Existing fakes in `managers.test.ts` and `managers-435.test.ts` now show an idle no-menu screen, and agentStatus "waiting" became "idle".

## Decisions
- Early re-read: main reads again after 1.5 s, at most 3 times in a row, when a read looks older than the previous one.
- `getSessionMessages`' older view after a channel event was reproduced with the real SDK in a test.
- `contracts.ts` (3,035 lines) was not split: only its docs and reason lists changed.
- The disabled-options reason is a tooltip only. The page's hint is built from main's message text.

## Touches
core: managers.ts, manager-question-memory.ts (new), manager-page.ts, manager-menu.ts, managers-live-updates.ts, contracts.ts. main: managers-rail.ts. renderer: routes/manager.$key.tsx, utils/manager-page.ts, manager-question-options.tsx. New tests: test/core/{manager-question-436,manager-actions-436,managers-live-updates-436}, test/renderer/manager-page-436. Skill (still to come, @scribe): managers-rail/SKILL.md.

## Sibling impact
No plugin bundle contains the touched functions (checked by grep): no plugin change and no version bump. The approval and permission menu reader is unchanged.

## Questions
- Is disabling the options for an unanswered menu in the transcript acceptable, beyond the spec?
- Assumed, not captured: the idle screens, the menus drawn under a question (built by hand or reused from task 269), and that no input box is drawn while a menu is open. Fine to carry as assumed in the done report?
