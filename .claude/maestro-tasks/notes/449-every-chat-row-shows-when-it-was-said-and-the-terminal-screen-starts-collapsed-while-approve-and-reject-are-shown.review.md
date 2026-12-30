# 449 manager review, round 1: direction brief

## Goal
Show in each row of the manager, worker and other-session chats when it was said: the time for today, the date and time otherwise, full date on hover. On the manager page, start the raw terminal screen collapsed behind "Show terminal screen" only while Approve/Reject are shown.

## Deviations
- The renderer's pure helpers (`rowTime`, `screenStartsCollapsed`, `terminalScreenToggleText`) went into `renderer/src/utils/manager-page-view.ts`, a file the ticket doesn't list.
- `routes/session.$id.tsx` is unchanged: it draws rows through `WorkerRow`, so it gets the times anyway.
- `routes/manager.$key.tsx` is unchanged as far as reported.
- No core change was needed for the collapse: it keys on `menuCard(page)?.menu.kind === "approval"`, which is true only when the buttons are actually shown.

## Decisions
- The assumption was checked first: the real SDK reader (0.3.241) passes the transcript timestamp through for the agent's own messages, so each core row gets an optional `at`.
- A tools row takes its first call's time. A row with a missing or unparseable time gets no field.
- User rows now also need a parseable time for the just-sent reply to match its transcript row. Previously an unparseable one matched no reply either.
- Menu choice and keys sent are unchanged. The guarded files changed for row times only.

## Touches
- core: `manager-page.ts`, `worker-conversation.ts` (both guarded), `contracts.ts`
- renderer: `manager-chat.tsx`, `worker-chat.tsx`, `utils/manager-page-view.ts`
- generated plugin libs: unchanged after `just plugin-libs`, so no version bump
- Not yet: tests (after the cold review), the managers-rail and manager-page skill docs (@scribe)

## Sibling impact
- The sidebar task of this batch shares `contracts.ts` and both skill files. This task's change to `contracts.ts` only adds an optional `at` field.
- 447: no overlap known.

## Questions
- None blocking. Risk: the SDK's type doesn't declare the timestamp, so an SDK upgrade could drop it silently. The planned reader test, which runs through the real SDK, would catch that.
