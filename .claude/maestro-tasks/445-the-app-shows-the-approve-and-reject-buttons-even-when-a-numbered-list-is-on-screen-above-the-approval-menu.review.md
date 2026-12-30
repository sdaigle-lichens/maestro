# 445 — manager review (round 1): direction brief

## Goal
Approval menus show Approve/Reject under herdr blocked, idle or done when the transcript has exactly one pending marked AskUserQuestion, and the screen ENDS with that question's menu block; text above the block is ignored.

## Deviations
- None from the ticket's rules. Replay result (from @backend): recording 1 (done) stopped by status alone; recording 2 (idle) stopped by status, and as blocked by the two "1." lines.
- Permission prompts unchanged (blocked only, whole screen): known limit, kept as the ticket says.

## Decisions
- One shared decision function for page load and button press (fresh status, transcript, screen before keys).
- Badge source: the pending marked question in the transcript (rail tooltip says "from the transcript").
- Renderer: header "Needs you: approve or reject"; reply box disabled with a hint at the buttons; approval menus only.
- managers.ts and manager-menu.ts now import each other (no load-time use; reviewer to judge).

## Touches
- core: manager-menu.ts (guarded), manager-page.ts, managers.ts
- renderer: utils/manager-page.ts, utils/managers.ts, components/manager-reply-box.tsx, routes/manager.$key.tsx
- next: @test (new fixture file, fix 15 old-layout approval fixtures and 1 old-idle-rule test, renderer fixtures' new needsPerson/approvalPending fields), @reviewer (+ cold review, guarded file), @scribe (managers-rail, manager-page sub-concept, guard-design).

## Sibling impact
- 442 shares manager-page.ts, managers.ts, the manager route/utils, managers-rail skill, manager-page sub-concept: whichever lands second merges the other.

## Questions
- None blocking. Hand check for the user: pending question present in the transcript while the menu is open (not checkable in the container); in-app Approve/Reject with a numbered question still on screen.

State: uncommitted on base c23552d4; affected tests 16 red (old fixtures/old rule, owned by @test); full verification left to the landing.
