# Every chat row shows when it was said, and the terminal screen starts collapsed while Approve and Reject are shown

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

App code, its tests and its skill docs for the manager, worker and other-session chats. It edits two guarded modules (the manager page and the worker conversation) to add row times only, so a cold review of the diff runs before the tests are written. Which menu gets buttons and which keys are sent stay exactly as they are.

1. **Message times.** Each row of the three chats shows when it was said: the time for today, the date and time otherwise, in the user's locale, with the full date on hover. Source: the timestamp the transcript records for that message; a tools row uses its first call's. A row with no recorded time shows none. Assumed, unverified: the SDK's transcript reader passes the timestamp through for the agent's own messages (its type does not declare one). Check this first; if it does not, report before building the display.

2. **Terminal screen during an approval.** When the manager page shows Approve / Reject, the raw terminal screen above them starts collapsed behind a "Show terminal screen" control. With no buttons it stays open as today. It also stays open for a permission prompt, because the command being allowed appears only on that screen.

Out of scope: loading older messages, permission prompt buttons, the sidebar.

## Acceptance criteria

- [ ] A test passes transcript entries with timestamps through the real SDK reader and gets a time on a manager text row and on a tools row.
- [ ] Rows in the manager, worker and other-session chats show the recorded time; a row without one shows none (tests).
- [ ] The matching of a just-sent reply with its transcript row still works (existing tests pass).
- [ ] The terminal screen starts collapsed only when Approve / Reject are shown, can be opened, and stays open for a permission prompt (tests).
- [ ] The existing menu and key tests pass unchanged.
- [ ] A cold review of the guarded files' change is done from the task text and diff before the tests are written, and its findings are answered.
- [ ] The manager-page notes and any skill describing the chat rows state the new times and the collapsed screen.

## Touched surfaces

- apps/maestro/src/core/manager-page.ts, worker-conversation.ts (guarded: row times only), contracts.ts
- apps/maestro/src/renderer/src/components/manager-chat.tsx, worker-chat.tsx; routes/manager.$key.tsx, routes/session.$id.tsx
- apps/maestro/.claude/skills/managers-rail/SKILL.md, .claude/skills/workers-and-landing/sub-concepts/manager-page.md (skill edits: commit and merge stops go to the user)
- plugins/maestro/scripts/lib/ (generated) and plugins/maestro/.claude-plugin/plugin.json, only if the rebuilt libs change; whoever merges bumps the version
- parallel OK with the sidebar task of this batch (shared: contracts.ts, both skill files, generated libs), either merge order, the later one brings in main
- parallel OK with 447, either merge order, the later one brings in main

## Blocked by

None — can start immediately
