# The app shows the Approve and Reject buttons even when a numbered list is on screen above the approval menu

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Desktop app, manager page. A change in the app's core source code (when an open approval menu is looked for, and how it is recognised), the renderer's status text and buttons, its tests, the managers-rail and guard-design skills and the manager-page sub-concept.

Problem (user report, 2026-12-29): "the app does not display the Approve for the commit". Two causes, both in the recordings of .claude/maestro-tasks/notes/approval-menu-screen.md:
1. Status. The page reads the screen, and presses keys, only when herdr says the manager is blocked. herdr said done or idle, never blocked, in every reading taken while an approval menu was open. So no menu is ever looked for.
2. Numbered list above. The recogniser wants exactly one line numbered 1. on the whole screen. A manager's own numbered question is often still visible above the menu, so there are two. An echoed pick with a cursor above the menu breaks the one-cursor rule the same way.
Fixing only one of them leaves the buttons missing.

First step: read that note (two redacted real approval menus, herdr's status second by second, the pending question's input, the versions). If it is missing or incomplete, stop and ask the manager; never invent a screen. Replay both recordings through today's code, once with the recorded status and once with blocked, and report which cause stops the buttons in each. If something else stops them too, fix it when it is in the touched surfaces, otherwise report it as a blocker.

Build:
- When to look: besides blocked, also when herdr says idle or done AND the manager's transcript has exactly one pending tool call, an AskUserQuestion with one question and a valid approval marker. A working manager, a missing or unknown status, or a manager not live in herdr: no buttons and no keys, as today. The status alone never shows a button: the screen must also end with that question's menu block.
- The same rule decides again right before the keys are pressed: fresh status, fresh transcript, fresh screen. Loading the page and pressing a button share one function for it, so they cannot disagree.
- While such a menu is recognised under idle or done, the page and the rail badge say the manager needs the person, not "Waiting for you" with a free reply box: the reply box is disabled with the hint that points at the buttons. If the badge cannot know without reading a screen, it goes by the pending marked question in the transcript; say which source was used.
- Check, and say in the done report, that the pending question is in the transcript file while the menu is still open (not checked in the note). If it cannot be checked in the container, list it as a hand check.
- For approvals, do not look for a menu among all numbered lines. The transcript holds the exact pending question and its options, so check that the screen ENDS with that question's menu block: the block's top rule, the question's own text compared without regard to line wrapping, the asked labels in order, Claude Code's own "Type something else", then the footer. After the footer only blank lines and the one closing rule line with the session name (as recorded) are allowed. Text above the block is ignored, whatever it holds.
- Inside the block nothing is loosened: an extra, missing, repeated or reordered numbered line, a second cursor, no cursor, or a fake list in a description or in the question text still means no buttons. An unclear start or end of the block means no buttons.
- Keys still come from the asked order, and the page still re-reads the screen before it presses anything and refuses when it changed.
- All other conditions stay: exactly one pending tool call, one question, a valid approval marker. The status rule changes only as written above.
- Permission prompts (Allow and Deny) keep today's rule, blocked status included, because their options are not in the transcript and no real screen of one is recorded. They keep both faults: write it down as a known limit, with what lifting it needs (a real recording of a permission prompt, with herdr's status).
- The checks that decide whether a reply or a pick may be typed share a function with this recogniser: do not loosen that function. They give the same results as today.
- Recorded facts stay separate: the layout seen on the recording's versions, and the keys last checked on Claude Code 2.1.352 and herdr 0.9.5. Do not claim the keys were checked on a newer version.
- Everything committed from the recording stays redacted: no home path, name, session id, socket path or unrelated conversation, with line structure, widths, numbering, cursor marks and labels kept.

The file is guarded, so the change gets the cold review.

## Acceptance criteria

- [ ] The done report says which cause stops the buttons in each recording; after the change both recorded menus, with their recorded status (done, idle), give Approve and Reject with the right keys, and so does recording 2 with the manager's numbered question above it
- [ ] Tests by status with a pending marked question and its menu on screen: blocked, idle and done give the buttons and press the key; working, unknown, missing and not live give none and press nothing
- [ ] Tests under idle and done give no buttons when: nothing is pending, the pending question has no approval marker, two calls are pending, or the screen shows the input box. A button is refused, nothing pressed, when the screen or the question changed since the page was read, or the fresh status is no longer blocked, idle or done
- [ ] While the menu is recognised under idle or done, the page and the rail badge say the manager needs the person, and the reply box is disabled with the hint about the buttons; a reply or a numbered pick is still refused while the menu is open
- [ ] Tests on the real layout, with a full-length approval question that wraps: a numbered question above the menu, an echoed pick with a cursor above it, and several lists above it all give the buttons
- [ ] Tests still refuse: a numbered line inside a description or the question text, a second cursor in the block, no cursor, an extra or missing option, a changed order, text after the footer other than the recorded closing rule, a block cut off at the top, and a menu whose question is not the pending one
- [ ] The existing recogniser tests keep their refusals; any older approval fixture changed to the real layout is named in the done report with the reason
- [ ] The reply and pick checks' tests and the 436 fixtures are unmodified and pass, and the same checks run on the new screens as extra cases
- [ ] Permission prompt behaviour is unchanged and its tests pass unmodified; its known limit is in the managers-rail skill and the done report
- [ ] The managers-rail skill, the manager-page sub-concept and the guard-design rule that describes the whole-screen reading now say: approvals are looked for under blocked, idle or done with a pending marked question and judged on the closing block, permission prompts only under blocked and on the whole screen; layout version and key-check version are listed separately
- [ ] The done report lists the hand check for the user: with a numbered question of the manager still on screen, an approval shows Approve and Reject in the app, and picking one is recorded

## Touched surfaces

- apps/maestro/src/core/manager-menu.ts (guarded)
- apps/maestro/src/core/manager-page.ts (loadManagerPage, answerManagerMenu), managers.ts (the badge)
- apps/maestro/src/renderer/src/utils/manager-page.ts, utils/managers.ts, components/manager-reply-box.tsx, routes/manager.$key.tsx, and their tests
- apps/maestro/test/core/manager-menu-269.test.ts, manager-page-269.test.ts, managers-435.test.ts and a new fixture file (not manager-screens-436.ts)
- apps/maestro/.claude/skills/managers-rail/SKILL.md, .claude/skills/workers-and-landing/sub-concepts/manager-page.md, .claude/skills/guard-design/SKILL.md
- parallel OK with 442 (shared: manager-page.ts, managers.ts, the manager route and its utils, the managers-rail skill, the manager-page sub-concept, manager page tests): 442 started first, so it normally merges first and this task merges main; if this task is ready first, it merges first

## Blocked by

- `441-the-manager-page-shows-the-messages-you-sent-while-the-manager-was-working.md`
