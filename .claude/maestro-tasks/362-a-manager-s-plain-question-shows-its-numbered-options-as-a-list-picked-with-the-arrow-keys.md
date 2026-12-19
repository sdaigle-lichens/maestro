# A manager's plain question shows its numbered options as a list picked with the arrow keys

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Today the Maestro app's manager page pins a manager's open marked plain question (the `[maestro-question]` marker line, the question, numbered options `1.`, `2.`, ..., then a line inviting an answer; see the maestro-manager skill's 'Asking the user in plain text') as plain text only. The user wants to answer it the way a Claude Code menu is answered.

Parse the numbered options of the open marked question in the app's core (beside the existing marked-question detection in the managers module), and show them on the manager page as a list: Up/Down arrows move the highlight, Enter or a click picks. A pick sends `<number>. <option text>` (user decision, 2026-12-18) as the reply through the existing manager reply path, under the same refusal rule as a typed reply (refused while the manager is not waiting). The free-text reply box stays, for answering in one's own words; keyboard focus in the text box keeps its own arrow-key behaviour (completion from 270, cursor movement) and never moves the option highlight. A marked question with no parsable numbered options falls back to today's plain text. Approval-escalation and permission menus are untouched: they stay real menus answered by 269's buttons. App-only change in code and tests; no plugin change, so no plugin version bump.

Testing per EPIC.md (simple tests only): unit tests of the option parser on recorded question texts (options present, none, a numbered list inside the question body before the options, multi-line option text), and at most a light test of the list's key states. The arrow/Enter feel and the reply reaching a live manager are checked by hand at acceptance.

## Acceptance criteria

- [ ] A marked question in the skill's format shows its options as a list on the manager page; Up/Down moves the highlight and Enter or a click sends `<number>. <option text>` as the reply.
- [ ] The pick goes through the existing reply path and is refused, with the same message, whenever a typed reply would be.
- [ ] A marked question without parsable numbered options shows as plain text, as today.
- [ ] The free-text reply box still works, and arrow keys typed in it never move the option highlight.
- [ ] Approval and permission menus still show 269's buttons, unchanged.
- [ ] Unit tests cover the option parser on recorded question texts.

## Touched surfaces

- apps/maestro/src/core/managers.ts (option parser beside isMarkedQuestion / openQuestionIndex)
- apps/maestro/src/renderer/src/routes/manager.$key.tsx (pinned question)
- a new or existing manager-page component for the option list
- apps/maestro/test/core (managers tests)
- IPC/page payload types if the parsed options travel from main (shared with the live-updates task)
- Merge order: this task first; the live-updates task merges after it and rebases

## Blocked by

- `361-a-sender-s-later-round-writes-its-own-numbered-message-file-so-an-earlier-round-s-file-is-never-overwritten.md`
