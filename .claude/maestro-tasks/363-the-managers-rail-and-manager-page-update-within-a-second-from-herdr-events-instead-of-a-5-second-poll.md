# The managers rail and manager page update within a second from herdr events instead of a 5-second poll

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

The user sees a 4-5 s delay between a manager answering in herdr and the Maestro app showing it. Cause: the app's main process reads herdr's pane list on a fixed 5 s interval (the managers rail poller, `MANAGERS_POLL_MS = 5000`), and the manager page reloads only when that poll sees a change.

Make the rail and an open manager page update within about a second. herdr's socket API (protocol 22, herdr 0.9.x) has an `events.subscribe` request with subscription events including `pane_agent_status_changed` and `pane_output_changed` (`herdr api schema --json`). The app's herdr client is CLI-only today (`execFile` per call) and herdr's CLI has no subscribe command, so this needs a long-lived connection to herdr's local socket, a new contract for the app-only herdr client module this epic owns. Run code-architecture-design for it (several valid shapes: the socket subscription, `herdr agent wait` per pane, or a shorter adaptive poll). The socket framing and socket path are assumed, unverified: confirm them against the schema and the live check below before building on them.

Behaviour: an event for a pane that is a known manager triggers a debounced refresh of that manager (rail badge and, when open, its page); events for other panes are ignored cheaply; transcript reads stay rate-limited per pane as today. When the subscription is unavailable (older herdr, socket refused, connection dropped), the app falls back to a slower poll (15 s) and reconnects with backoff; a drop never stops the rail updating. Parse events tolerantly per EPIC.md (unknown fields ignored, unreadable input means unavailable, never a throw), keep explicit pane ids, and record the herdr version the subscription was built against. App-only change in code and tests; no plugin change, so no plugin version bump.

Precondition (EPIC.md 'Live checks are preconditions'): before this task is spawned, the user runs a one-time live check on the host that a client subscribing over herdr's socket receives `pane_agent_status_changed` when a Claude pane goes from working to waiting; the manager records the result and the exact request/response shape here.

**Live check result (2026-12-26, run by the user on the host): PASS**, herdr 0.9.5, protocol 22. Framing: newline-delimited JSON over the unix socket whose path `herdr status server` prints on its `socket:` line; the connection stays open and events follow the reply on it.

- Request: `{"id":"maestro-363-check","method":"events.subscribe","params":{"subscriptions":[{"type":"pane.agent_status_changed","pane_id":"w1:p1"}]}}` (the check sent one entry per agent pane)
- Reply: `{"id":"maestro-363-check","result":{"type":"subscription_started"}}`
- Event: `{"data":{"agent":"claude","agent_status":"idle","pane_id":"w1:pQ","workspace_id":"w1"},"event":"pane.agent_status_changed"}`

Limits of that check: the one event seen was a pane going from `done` to `idle`; a `working` to waiting change was not observed, so check it by hand at acceptance. From the schema, not tested live: the subscription type is `pane.agent_status_changed` (dots, not the underscore name above) and requires a `pane_id`, so a manager pane that appears later needs its own subscription; `pane_output_changed` is not among the subscribable types (`pane.output_matched` is, and needs a pattern).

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

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q004 (2026-12-26T23:56:24.434Z)

Question:

> # 363: design choice for the herdr event subscription (code-architecture-design)
>
> The start gate ran code-architecture-design, as the ticket asks. I need your go-ahead on the design below and an answer to the one open question. Unless you say otherwise, I will build it as written, using the default in the open question.
>
> ## Design Brief
>
> **Module:** `managersLiveUpdates` (core). It keeps the managers rail fresh: it combines herdr's agent-status events with a backstop poll, debounces bursts per pane, and reconnects with backoff.
>
> **Concepts touched:** managers-rail (herdr-client.ts as the only herdr caller, the managers-rail.ts poller, the transcript throttle in managers.ts), electron-shell-invariants (main-owned snapshot), and the isolation list in test/isolation.test.ts (herdr-client gains `node:net`).
>
> **Interface:**
> - `herdr-client.ts` adds one port, `HerdrEventSource`: `watch(paneIds: string[]): void` (replaces the watched set) and `close(): void`. It is created as `nodeHerdrEvents(opts, { onEvent(e: HerdrEvent), onState(s: "live" | "unavailable") })`. `HerdrEvent = { paneId, agentStatus: string | null }`.
>   - The adapter reads the socket path from the `socket:` line of `herdr status server`, which goes through the existing exec. It opens a unix socket and sends one `events.subscribe` request with one `{type: "pane.agent_status_changed", pane_id}` entry per watched pane. It expects `subscription_started`, then reads newline-delimited JSON.
>   - A changed pane set means a new connection with the new set; that makes no assumption about a second subscribe on the same connection.
>   - An empty set means no connection.
>   - The adapter never throws. Anything refused, dropped or unreadable is reported through `onState("unavailable")`.
> - `parseHerdrEvent(line): HerdrEvent | null` is pure and tolerant. It ignores unknown fields and returns null for unreadable input or an id that is not explicit. It accepts the event name with dots or with underscores.
> - `HERDR_EVENTS_BUILT_AGAINST = "0.9.5 / protocol 22"` records the herdr version.
> - `managersLiveUpdates({ source, refresh, managerPanes, timers })` is the core driver, with `start()` and `stop()`.
>   - After every refresh it calls `source.watch(managerPanes())`.
>   - An event for a watched pane schedules one refresh per pane, debounced by `EVENT_DEBOUNCE_MS = 250`. An event for an unwatched pane is dropped before any read.
>   - On `unavailable` it polls every `MANAGERS_FALLBACK_POLL_MS = 15_000` and reconnects with backoff (1 s, 2 s, 4 s, ... capped at 30 s, reset on `live`).
>   - `refresh` is `refreshManagers`. Its in-flight sharing stays, and so does the transcript throttle: a status change already makes `factsFor` re-read only that pane's transcript.
>
> **Hidden behind it:** the socket, the framing, the subscribe handshake, re-subscribing when panes change, the debounce, the backoff and the fallback poll. `managers-rail.ts` only wires `start` and `stop` in place of its `setInterval`.
>
> **Seam:** `HerdrEventSource` is a port at herdr, which is a true external. It has two adapters: the `node:net` one in the app and a fake in tests. The timers are injected (vitest fake timers). The renderer is unchanged: every event is a status change, so the snapshot's `state` changes, the existing `managers:changed` push fires, and the open page already reloads on each push.
>
> **Alternatives rejected:**
> - `herdr agent wait` per pane: one child process per manager, no burst control, and it still needs a fallback.
> - A shorter adaptive poll (for example 1 s): it reads `pane list` every second all day and is still not event-driven.
> - A new `managers:pageChanged(key)` IPC: not needed while every event changes the snapshot.
>
> **Tests:** `parseHerdrEvent` tolerance. The driver with a fake source and fake timers:
> - an event for a manager pane gives one refresh after a burst;
> - an unrelated pane gives no refresh and no transcript read;
> - unavailable switches to the 15 s poll;
> - a drop reconnects with backoff, and `live` resets the backoff.
>
> Optionally, the adapter's framing against a local `net` server in a tmp dir (not herdr). No live herdr in tests, and no tests are deleted.
>
> **Open questions:** see below.
>
> ## Open question for you
>
> **While the subscription is live, what backstop poll should run?** A new manager pane can only be found by `pane list`, because a subscription needs a `pane_id`.
> - My default: 15 s in both modes. New-manager discovery goes from 5 s to at most 15 s, and existing managers update within about a second.
> - The other option: keep 5 s while live, which means no regression in discovery but no load saving.

Answer:

> Go ahead with the design as written. Backstop poll: your default, 15 s in both modes. Finding a new manager within 15 s is acceptable.
>
> Two behaviours the design must also cover, both from the first acceptance criterion:
> 1. A fast turn. If a manager goes idle, working, idle inside one debounce window, the status ends where it started, so the snapshot may not change and no push may fire. The open page must still show the new message within about a second. "Every event changes the snapshot" does not hold there; cover this case and give it a unit test. How is your choice.
> 2. The gap around a connection. Status changes that happen while the stream is down, or while the watched set is being replaced, are never delivered. Refresh once each time the subscription becomes live, so they do not wait for the 15 s poll. Take care that this refresh does not itself cause another reconnect when the pane set is unchanged.
>
> Not required: the schema lists pane.agent_detected with no pane_id, which could find new managers sooner. It was not tested live, so do not depend on it.
