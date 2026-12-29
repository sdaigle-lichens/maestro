# 441 manager review: direction brief (round 1)

## Goal
The manager page shows the user's messages absorbed mid-turn (`queued_command` attachments) as ordinary user rows, read-only from the session transcript and placed by the `parentUuid` chain. Who wrote a row is decided fail-closed.

## Deviations
- None from the ticket's scope. The renderer needed no logic change: the existing one-to-one waiting-row match already covers the new rows, so only its comments were updated.

## Decisions
- SDK 0.3.241 has no attachments option. The raw transcript is read through `importSessionToStore`, which the SDK marks @alpha. If it fails, the page shows what it shows today.
- `humanTurn` false: never shown as the user's. `humanTurn` missing: the origin decides (kind must be exactly `human`).
- After a compaction: only absorbed rows after the last compaction show. Ones in the preserved segment do not, so no more than today.
- Refresh: main sends a `managers:activity` push when a new absorbed message appears, so it shows at the next rail refresh, not instantly.
- A row's time is the entry's timestamp first, then the attachment's. @backend's payload states the reverse order; the match is unaffected either way.
- Measured on 82 MB / 60k entries: about 185 ms before, about 305 ms after when the transcript changed; about 185 ms while it is unchanged.

## Touches
- New guarded module apps/maestro/src/core/manager-absorbed.ts, added to .claude/skills/guard-design/guarded-files.txt
- core/manager-page.ts (guarded), core/agent-sdk.ts, core/index.ts, main/managers-rail.ts
- Comments only: renderer utils/manager-page.ts, routes/manager.$key.tsx
- Still to come: tests (@test), managers-rail skill and the 414 note (@scribe)

## Sibling impact
- Builds on 440's merged code (base 6783e966). The question, answer and approval rules are not touched.

## Questions
- Is depending on the @alpha `importSessionToStore` acceptable, given it fails closed? The alternative is reading the JSONL file directly.
- An app-sent message and a terminal-typed one look the same. Fine for this ticket?
