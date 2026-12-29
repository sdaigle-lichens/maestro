# 435 manager review: direction brief

## Goal
Live non-epic managers (those recorded on lone tasks, or whose stored role is manager) get one avatar per session and a working manager page. Epic managers are unchanged.

## Deviations
- `shared/ipc.ts` was edited to re-export `ManagerTaskRef`. It is not in the ticket's touched surfaces.
- The "Not running" tooltip keeps its epic wording. That is in scope: closed non-epic managers are never listed there.
- No rendering test of the route or components exists, because the renderer tests have no jsdom. The renderer logic is covered by util tests.

## Decisions
- Session key: `<main root>#session:<sid>`. It can never equal an epic key.
- A pane that herdr reports with no session id can never be a non-epic manager, because no key can be built.
- When herdr is unavailable, a manager with no task is refused as unknown. This fails closed.
- When the session now manages an epic, `page.key` returns the epic key. The renderer moves the draft and navigates there.
- After a session key redirects to an epic, the epic's cached conversation stays until the next event or up to 30 s.
- A key that main no longer knows keeps its last page, shown as not running, with every send refused.

## Touches
- core: managers.ts, manager-page.ts (guarded: cold review), manager-completions.ts, contracts.ts
- main: managers-rail.ts
- renderer: managers-rail.tsx, manager-reply-box.tsx, utils/managers.ts, utils/manager-page.ts, utils/reply-box.ts, routes/manager.$key.tsx, shared/ipc.ts
- tests: new test/core/managers-435.test.ts (11 tests); the renderer manager tests were updated
- Not touched: plugins/ and the plugin libs (no rebuild needed)

## Sibling impact
- 434: parallel; merge 434 first, then this task rebases (routes/manager.$key.tsx, utils/manager-page.ts, managers-rail/SKILL.md).
- The managers-rail skill update is the scribe step (a skill gap is filed).

## Questions
- None blocking. Is the fail-closed choice for a manager with no task, when herdr is unavailable, acceptable?
