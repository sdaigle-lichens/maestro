# A manager's question reads as a normal chat message with only its answer options above the reply box

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

On the Maestro app's manager page, an open marked plain question is shown twice today: once in the conversation and once in an amber, warning-looking 'Open question' panel above the reply box. Change the page's display code (renderer source) so the question reads as a normal conversation message and only its numbered answer options sit above the reply box.

In the conversation, the open question's message uses a light info style instead of amber, and leaves out its numbered options while those are shown above the reply box. Once the question is answered (it is no longer the page's pinned question), its message shows the full original text again, options included, so the history keeps what each number meant. Only the pinned question's message is changed; every other message is shown as before.

Above the reply box, show only the pick list of options, in the same info style: no 'Open question' heading and no repeated question text. Picking by click, Up/Down and Enter, the disabled state with its hint, and the refusal line keep working as they do now. When the pinned question has no parsed options, nothing is shown above the reply box and the conversation shows its full text. When the pinned question's message is not among the conversation entries the page received (the page keeps only the newest ones), show its text without the options above the pick list, or its full text when it has no options, so the user never answers a question they cannot see.

Data source: everything comes from the existing manager page payload. The pinned question already carries its id (the same id as its conversation entry), full text, parsed options and a display text without the options. No new parsing, IPC field or core change is expected; the core manager page module is guarded, so leave it alone.

Info style: no dedicated info colour was found in the app's styles (assumed, not exhaustively checked). Use an existing theme token such as the primary colour, or a blue, readable in both light and dark themes. Do not add a new theme system.

Out of scope: approval and permission menus and their card, the blocked section, the rail's badges, how questions are detected, and the plugin (no plugin version bump).

Also update the page's source comments and the managers-rail concept skill where they describe the pinned question. Epic testing rule: simple, cheap unit or light component tests only; no Electron, Playwright, live herdr or real Claude session.

## Acceptance criteria

- [ ] An open question with parsed options appears in the conversation without its option lines, with the rest of its text (including the closing invitation line) intact, and its options appear once, above the reply box.
- [ ] The area above the reply box shows no 'Open question' heading and no question text when the question's message is in the conversation.
- [ ] Neither the open question's message nor its option list uses amber or warning styling; both use one info style that is readable in light and dark themes.
- [ ] Once the question is no longer pinned, its conversation message shows its full text with the options again.
- [ ] A pinned question with no parsed options shows its full text in the conversation and nothing above the reply box.
- [ ] A pinned question whose message is not among the page's entries shows its text above the reply box, with its pick list when it has options.
- [ ] Click, Up/Down and Enter picking, the disabled state with its hint, and the refusal line behave as before; approval and permission menus, the blocked section and the rail badges are unchanged.
- [ ] Light tests cover which text a conversation message shows (pinned with options, pinned without options, no longer pinned) and when the question text shows above the reply box.
- [ ] The managers-rail skill describes the new display, and no core or plugin file is changed.
- [ ] The done report lists one check for the user to do by hand in the running app: a live question shows its options once, above the reply box, and they return to the chat message after an answer.

## Touched surfaces

- apps/maestro/src/renderer/src/routes/manager.$key.tsx
- apps/maestro/src/renderer/src/components/manager-question-options.tsx
- apps/maestro/src/renderer/src/utils/manager-page.ts
- apps/maestro/test/renderer/manager-page-268.test.ts (or a new test file beside it)
- apps/maestro/.claude/skills/managers-rail/SKILL.md

## Blocked by

None — can start immediately
