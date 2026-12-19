# The managers rail and manager page update within a second from herdr events instead of a 5-second poll

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

The user sees a 4-5 s delay between a manager answering in herdr and the Maestro app showing it. Cause: the app's main process reads herdr's pane list on a fixed 5 s interval (the managers rail poller, `MANAGERS_POLL_MS = 5000`), and the manager page reloads only when that poll sees a change.

Make the rail and an open manager page update within about a second. herdr's socket API (protocol 22, herdr 0.9.x) has an `events.subscribe` request with subscription events including `pane_agent_status_changed` and `pane_output_changed` (`herdr api schema --json`). The app's herdr client is CLI-only today (`execFile` per call) and herdr's CLI has no subscribe command, so this needs a long-lived connection to herdr's local socket, a new contract for the app-only herdr client module this epic owns. Run code-architecture-design for it (several valid shapes: the socket subscription, `herdr agent wait` per pane, or a shorter adaptive poll). The socket framing and socket path are assumed, unverified: confirm them against the schema and the live check below before building on them.

Behaviour: an event for a pane that is a known manager triggers a debounced refresh of that manager (rail badge and, when open, its page); events for other panes are ignored cheaply; transcript reads stay rate-limited per pane as today. When the subscription is unavailable (older herdr, socket refused, connection dropped), the app falls back to a slower poll (15 s) and reconnects with backoff; a drop never stops the rail updating. Parse events tolerantly per EPIC.md (unknown fields ignored, unreadable input means unavailable, never a throw), keep explicit pane ids, and record the herdr version the subscription was built against. App-only change in code and tests; no plugin change, so no plugin version bump.

Precondition (EPIC.md 'Live checks are preconditions'): before this task is spawned, the user runs a one-time live check on the host that a client subscribing over herdr's socket receives `pane_agent_status_changed` when a Claude pane goes from working to waiting; the manager records the result and the exact request/response shape here.

Testing per EPIC.md (simple tests only): unit tests with a fake herdr event source (an event for a manager pane triggers one debounced refresh; unrelated panes do not; a dropped stream falls back to the poll and reconnects). No live herdr in tests. The under-a-second feel is checked by hand at acceptance.

## Acceptance criteria

- [ ] With herdr's event subscription available, a manager's new message or question shows in the rail and on its open page within about a second of herdr reporting it (checked by hand at acceptance).
- [ ] An event for a pane that is no known manager triggers no transcript read.
- [ ] Bursts of events for one pane produce one debounced refresh.
- [ ] When the subscription is unavailable or drops, the rail keeps updating from a 15 s fallback poll and the app reconnects with backoff.
- [ ] Malformed or unknown herdr events are ignored without a throw.
- [ ] Unit tests cover the debounce, the unrelated-pane filter and the fallback/reconnect, with a fake herdr event source.

## Touched surfaces

- apps/maestro/src/core/herdr-client.ts (owner: this epic; new subscription transport)
- apps/maestro/src/main/managers-rail.ts (poller, MANAGERS_POLL_MS, refresh triggers)
- apps/maestro/src/core/managers.ts (per-pane refresh, if needed)
- apps/maestro/src/renderer/src/routes/manager.$key.tsx and managers-context.tsx (reload on push)
- apps/maestro/test/core (herdr client and managers tests)
- parallel OK, merge order arrow-key-options task then this task, this task rebases

## Blocked by

- `361-a-sender-s-later-round-writes-its-own-numbered-message-file-so-an-earlier-round-s-file-is-never-overwritten.md`
