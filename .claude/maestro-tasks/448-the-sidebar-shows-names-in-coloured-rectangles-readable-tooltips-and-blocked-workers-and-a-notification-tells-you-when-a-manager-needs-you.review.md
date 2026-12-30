# Manager review, round 1: task 448

## Goal
Items 1-4 of the task: tooltips drawn outside the scrolling sidebar; rounded rectangles with name and state; a blocked-worker count badge; desktop notifications with sound and their two switches.

## Deviations
- The text colour on palette colours is now #000000, not #111827, so every palette colour reaches 4.5:1 contrast (#0284c7 only got 4.33). `managers-rail-267` test updated to match.
- None in scope: no guarded file changed; `just plugin-libs` left the libs unchanged.

## Decisions
- An event that happens while a window has the focus, or with notifications off, is used up: it is never shown later (the ticket doesn't say).
- A manager first seen after the baseline that is already blocked notifies (it was not in the baseline).
- Sidebar 180 px, no collapse control; the renderer reads other sessions' colour from a field core sends.

## Touches
- core: contracts.ts, live-sessions.ts, managers.ts, new manager-blocked-workers.ts, new manager-notifications.ts
- main: index.ts, ipc.ts, managers-rail.ts, new notifications.ts; shared/ipc.ts; preload/index.ts
- renderer: components/managers-rail.tsx, utils/managers.ts, utils/other-sessions.ts
- test: renderer/managers-rail-267.test.ts (expected colour only)
- Not yet: the new tests (@test), the skill docs (@scribe)

## Sibling impact
contracts.ts shared with the message-times task of this batch; the skill files are edited later by @scribe. 447: no shared files seen yet.

## Questions
1. Are the two notification decisions above the direction you want (focused or off: the event is dropped, not queued; blocked when first seen after the baseline: notify)?

Checks so far: `just typecheck` pass, `just affected-tests` 10984 passed, 0 failed, on base 195bfbf5 (uncommitted). Full verification left to the landing.
