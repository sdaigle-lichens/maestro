# 414 direction brief (manager review, round 1)

## Goal
A person on a manager's page can send a reply while the manager works. A pinned question's options can still be picked only while it waits. Blocked and not-in-herdr refusals stay as they were, judged again at send time.

## Deviations
- **An absorbed message stays "waiting".** When the manager reads a message during its turn, the row stays "waiting" until the page closes. The SDK reader (getSessionMessages) never returns a message absorbed mid-turn: it is stored as an `attachment` of type `queued_command`, and the reader drops attachments. Only a message still queued when the turn ends comes back, as a `user` row. Findings: notes/414-mid-turn-transcript.md.
- **Option picks also add a waiting row.** The ticket did not ask for this (frontend's addition).
- **Unverified.** A recorded transcript of a human-typed absorbed prompt, and herdr typing into a working agent. Both go in the done report as host hand checks.

## Decisions
- New IPC `managers:pick` (pickManagerOption) with its own rule (pickRefusal: waiting only). The page data gains `canPickOption` / `pickBlockedReason`. replyRefusal now accepts working. The 'working' refusal reason is removed.
- Waiting rows live in the page's own state, for one manager while its page is open. Each send pairs one to one with the first unused transcript `user` row that has the same trimmed text and a timestamp no earlier than the send. A paired row is removed, so it never shows twice. No label says "read".
- replyHint and pickHint never use the refusal text. 'Nothing was sent' shows only after a failed or refused send.

## Touches
core/manager-page.ts (guarded), core/contracts.ts, core/managers.ts (user entries get `at` from their timestamp), main/ipc.ts, main/managers-rail.ts, preload, shared/ipc.ts; renderer route manager.$key.tsx, manager-reply-box.tsx, manager-question-options.tsx, utils/manager-page.ts; tests managers.test.ts, manager-page-268.test.ts. Skill managers-rail: left to @scribe.

## Sibling impact
ManagerReplyResult changed shape: `ok` now carries state and sentAt, and the 'working' reason is gone. Other epic tasks that read it must follow.

## Questions
Is it acceptable that a message absorbed mid-turn keeps its waiting row until the page closes? The alternative would read the raw .jsonl for queued_command attachments, outside the SDK reader.
