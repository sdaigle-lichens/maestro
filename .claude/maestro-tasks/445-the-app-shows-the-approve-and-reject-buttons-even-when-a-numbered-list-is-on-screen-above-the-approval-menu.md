# The app shows the Approve and Reject buttons even when a numbered list is on screen above the approval menu

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Desktop app, manager page. A change in the app's core source code (how an open approval menu is recognised), its tests, the managers-rail and guard-design skills and the manager-page sub-concept.

Problem (user report, 2026-12-29): "the app does not display the Approve for the commit". The recogniser wants exactly one line numbered 1. on the whole screen it reads. A manager often has its own open question, with a numbered list, still visible above the approval menu, so there are two and no buttons show. An echoed pick with a cursor above the menu breaks the one-cursor rule the same way. This cause is inferred from the code and a screen read seconds before a menu opened, not seen on a menu.

First step: read .claude/maestro-tasks/notes/approval-menu-screen.md, a redacted recording of a real approval menu made by the manager. It holds the screen as herdr returned it, the pane's status at that moment, the pending question's transcript entry, any other call without a result, and the Claude Code and herdr versions. If it is missing or incomplete, stop and ask the manager; never invent a screen. Replay it through today's recogniser:
- No buttons because of the list or cursor above the menu: the cause is confirmed.
- No buttons for another reason (a changed label, header, footer, pane status or transcript entry): fix that reason if it is in this module, otherwise report it as a blocker, and say so.
- Buttons already shown: build a screen from the recorded menu block and the recorded conversation lines with a numbered list above it, label it composed, and report the cause as not directly observed.

Build:
- For approvals, do not look for a menu among all numbered lines. The transcript holds the exact pending question and its options, so check that the screen ENDS with that question's menu block: the block's top rule, the question's own text compared without regard to line wrapping, the asked labels in order, Claude Code's own "Type something else", then the footer, with nothing but blank lines after it. Text above the block is ignored, whatever it holds.
- Inside the block nothing is loosened: an extra, missing, repeated or reordered numbered line, a second cursor, no cursor, or a fake list in a description or in the question text still means no buttons. An unclear start or end of the block means no buttons.
- Keys still come from the asked order, and the page still re-reads the screen before it presses anything and refuses when it changed.
- All other conditions stay: exactly one pending tool call, one question, a valid approval marker, the same status checks.
- Permission prompts (Allow and Deny) keep today's rule, because their options are not in the transcript and no real screen of one is recorded. They keep the same fault: write it down as a known limit, with what lifting it needs (a real recording of a permission prompt).
- The checks that decide whether a reply or a pick may be typed share a function with this recogniser: do not loosen that function. They give the same results as today.
- Recorded facts stay separate: the layout seen on the recording's versions, and the keys last checked on Claude Code 2.1.352 and herdr 0.9.5. Do not claim the keys were checked on a newer version.
- Everything committed from the recording stays redacted: no home path, name, session id, socket path or unrelated conversation, with line structure, widths, numbering, cursor marks and labels kept.

The file is guarded, so the change gets the cold review.

## Acceptance criteria

- [ ] The done report says which of the three replay outcomes happened; after the change the recorded screen gives Approve and Reject with the right keys, and so does the failing screen (recorded, or composed and labelled so)
- [ ] Tests on the real layout, with a full-length approval question that wraps: a numbered question above the menu, an echoed pick with a cursor above it, and several lists above it all give the buttons
- [ ] Tests still refuse: a numbered line inside a description or the question text, a second cursor in the block, no cursor, an extra or missing option, a changed order, text after the footer, a block cut off at the top, and a menu whose question is not the pending one
- [ ] The existing recogniser tests keep their refusals; any older approval fixture changed to the real layout is named in the done report with the reason
- [ ] The reply and pick checks' tests and the 436 fixtures are unmodified and pass, and the same checks run on the new screens as extra cases
- [ ] Permission prompt behaviour is unchanged and its tests pass unmodified; its known limit is in the managers-rail skill and the done report
- [ ] The managers-rail skill, the manager-page sub-concept and the guard-design rule that describes the whole-screen reading now say: approvals are judged on the closing block, permission prompts on the whole screen; layout version and key-check version are listed separately
- [ ] The done report lists the hand check for the user: with a numbered question of the manager still on screen, an approval shows Approve and Reject in the app, and picking one is recorded

## Touched surfaces

- apps/maestro/src/core/manager-menu.ts (guarded)
- apps/maestro/test/core/manager-menu-269.test.ts, manager-page-269.test.ts, managers-435.test.ts and a new fixture file (not manager-screens-436.ts)
- apps/maestro/.claude/skills/managers-rail/SKILL.md, .claude/skills/workers-and-landing/sub-concepts/manager-page.md, .claude/skills/guard-design/SKILL.md
- parallel OK with 442 (both change the managers-rail skill, the manager-page sub-concept and manager page tests): merge order this task then 442; if 442 is ready first it merges first and this task merges main

## Blocked by

- `441-the-manager-page-shows-the-messages-you-sent-while-the-manager-was-working.md`
