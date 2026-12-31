# 454 manager review, round 1: direction brief

## Goal
Replace the "Read only" line with a reply box in the other-session chat and the worker-tab chat. Text goes verbatim to that session's herdr pane. Docker workers get it through `herdr pane run` after a container-name check; every other chat keeps `herdr agent prompt`.

## Deviations
- None from the ticket, as far as the agents report.
- A worker tab whose conversation can't be read shows no waiting rows for sent messages.

## Decisions
- One shared checked send in core (`checked-send.ts`) takes a target lookup. The manager reply uses it and keeps its channel and rules.
- New channels `sessions:reply` and `sessions:completions` take the typed session ref and never a pane id.
- Both lookups read herdr's pane list uncached.
- The Docker container name comes from the launcher's `containerNameFor`.
- `reply-pending.ts` (waiting-row matching) is added to the renderer-safe list.
- New guarded modules: checked-send.ts, session-reply.ts, live-sessions.ts, herdr-client.ts.
- No plugin version bump: `just plugin-libs` changed no bundle.

## Touches
- core: checked-send.ts (new), session-reply.ts (new), reply-pending.ts (new), herdr-client.ts, live-sessions.ts, manager-page.ts, worker-conversation.ts, manager-completions.ts, contracts.ts
- main: ipc.ts, managers-rail.ts, session-logs.ts
- preload/index.ts, shared/ipc.ts
- renderer: manager-reply-box, worker-chat, manager-chat, managers-rail, routes manager.$key and session.$id, utils manager-page, session-reply (new), manager-worker-tabs, dev-stub/session-log
- skills: managers-rail, workers-and-landing manager-page.md; guard-design guarded-files.txt
- tests: isolation.test.ts, worker-conversation-442.test.ts; tsconfig.web.json

## Sibling impact
- 452 shares the workers-and-landing skill. Whichever lands second brings in main.

## Questions
- The JSON shape of `herdr pane process-info` is not verified on a real herdr. The parser refuses what it can't read, which would block every Docker reply until fixed.
- `--` before text that starts with a dash is not verified on a real herdr.
- A resumed worker's container name is assumed to match `containerNameFor`.
- These are left to the user's hand checks in the done report unless you want them settled first.
