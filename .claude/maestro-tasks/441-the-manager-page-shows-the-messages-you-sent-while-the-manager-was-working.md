# The manager page shows the messages you sent while the manager was working

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Desktop app, manager page. A change in the app's core and main-process source code (how the page reads a manager's conversation), its tests, a small renderer check, and the managers-rail skill.

Problem (user report, 2026-12-29): a message sent while the manager works never shows in the chat once the manager has read it during its turn. Claude Code records such a message as a `queued_command` attachment, and the SDK's conversation reader returns only user, assistant and system entries. The app shows only its own waiting row, which is lost when the page closes; a message typed in the terminal has no row at all. Task 414 left this as a known limit because no real example had been seen. One has now: see .claude/maestro-tasks/notes/441-human-mid-turn-message.md (recorded shape) beside notes/414-mid-turn-transcript.md.

Build:
- Read the user's own absorbed messages from the manager session's transcript file, read-only, and give them to the page as ordinary `user` rows, with their time, so they look like any other message of the user.
- Data source of every such row: the transcript file of the session the page already reads, found the way the app already finds it. Nothing is stored by the app.
- Fail closed on who wrote it. A row is the user's only when the entry is an attachment of type `queued_command`, with `commandMode` `prompt`, an `origin` whose kind is exactly `human`, not marked meta, and not in a side chain. Anything else (a channel event, another session's or an agent's message, a missing or unknown origin, a prompt of an unexpected shape) is never shown as the user's. Text inside a message never decides this. Decide what a recorded entry with `humanTurn` missing or false means from the evidence, and say so in the code.
- Place: where the manager read it, from the entry chain (`parentUuid`) and not from its time, which is when it was queued and is earlier than the entry before it. Only entries of the conversation branch the page shows; an absorbed message of an abandoned branch does not show. After a compaction, show what the page's reader still shows, no more.
- The waiting row the app shows after a send is replaced by the real row through the existing one-to-one match (same trimmed text, time not before the send), so a message never shows twice. A message still queued at the end of the turn becomes an ordinary user entry and must also show once.
- The page refreshes when such a message is absorbed, as it does for other new entries.
- An unreadable, missing, half-written or very large transcript file never breaks the page: it then shows what it shows today. The page reloads often, so reading must not noticeably slow a long session; measure it on a large transcript and give the figures in the done report.

The question rules do not change here: the pinned question, the open-question memory, the reply, pick and menu rules, and any approval read exactly what they read today. An absorbed message is a display row only and is never evidence of an answer or an approval. If you find that an answer absorbed mid-turn leaves its question open on the page, report it in the done report, don't fix it.

The core page module is a guarded file, so the change gets the cold review. Prefer a separate small module for reading and judging these entries over growing the page module; if it decides who wrote a message, add it to the guarded-files list.

The SDK may gain a way to return attachments: check the installed version's types first and use it if it exists. Assumed, unverified: the pinned version (0.3.241 when 414 looked) has none.

## Acceptance criteria

- [ ] A test built on the recorded shape in notes/441-human-mid-turn-message.md shows the message once, as a user row with its time, after the entry it follows in the chain and before the manager's next message
- [ ] Channel events, messages from other sessions or agents, meta entries, side-chain entries, and entries with a missing or unknown origin never show as the user's, including when their text imitates a user's message; tests use the recorded shapes in notes/436-samples.json
- [ ] The app's waiting row and the real row never show together for one send; two identical messages sent one after the other show twice, not once
- [ ] A message still queued at the end of a turn and then submitted as an ordinary prompt shows once
- [ ] An absorbed message of an abandoned branch does not show, and the rows before a compaction show no more than they do today
- [ ] The page's newest-rows limit and its count of older rows include these rows correctly
- [ ] With a missing, unreadable, half-written or malformed transcript file the page shows what it shows today, with no error to the user
- [ ] The pinned question, open-question memory, reply, pick, menu and approval behaviour are unchanged: their existing tests pass unmodified
- [ ] The done report gives the time to load the page on a large transcript before and after the change
- [ ] The managers-rail skill describes the new rows, their data source and the authorship rule, and no longer lists this as a limit; notes/414-mid-turn-transcript.md points to the 441 note
- [ ] The done report lists the hand checks for the user: send a message from the app while the manager works, see it once in the chat after the manager reads it, leave the page and come back and still see it; the same for a message typed in the terminal

## Touched surfaces

- apps/maestro/src/core/manager-page.ts (guarded)
- apps/maestro/src/core/agent-sdk.ts or a new core module for absorbed messages
- apps/maestro/src/core/managers.ts (message type or reader, if needed)
- apps/maestro/src/main/managers-rail.ts (reader wiring)
- apps/maestro/src/renderer/src/utils/manager-page.ts (waiting-row match and its comments; 440 changes it too: 441 starts from 440's merged code)
- apps/maestro/test/core and apps/maestro/test/renderer manager page tests
- apps/maestro/.claude/skills/managers-rail/SKILL.md (440 changes it too)
- .claude/skills/guard-design/guarded-files.txt (if a new module decides authorship)
- .claude/maestro-tasks/notes/414-mid-turn-transcript.md
- plugins/maestro/scripts/lib and plugin.json only if a changed core file is in a plugin entry's graph (whoever merges bumps)

## Blocked by

- `440-the-manager-page-shows-a-working-row-in-the-chat-stops-jumping-while-you-read-and-its-answer-options-work-from-the-keyboard.md`
