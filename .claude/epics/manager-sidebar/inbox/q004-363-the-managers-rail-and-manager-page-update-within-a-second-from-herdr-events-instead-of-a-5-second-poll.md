# Question q004: 363-the-managers-rail-and-manager-page-update-within-a-second-from-herdr-events-instead-of-a-5-second-poll.md

- Task: 363-the-managers-rail-and-manager-page-update-within-a-second-from-herdr-events-instead-of-a-5-second-poll.md
- Question file: .claude/maestro-tasks/notes/363-the-managers-rail-and-manager-page-update-within-a-second-from-herdr-events-instead-of-a-5-second-poll.question.md
- Written: 2026-12-26T23:55:57.896Z
- From session: manager-sidebar-363

# 363: design choice for the herdr event subscription (code-architecture-design)

The start gate ran code-architecture-design, as the ticket asks. I need your go-ahead on the design below and an answer to the one open question. Unless you say otherwise, I will build it as written, using the default in the open question.

## Design Brief

**Module:** `managersLiveUpdates` (core). It keeps the managers rail fresh: it combines herdr's agent-status events with a backstop poll, debounces bursts per pane, and reconnects with backoff.

**Concepts touched:** managers-rail (herdr-client.ts as the only herdr caller, the managers-rail.ts poller, the transcript throttle in managers.ts), electron-shell-invariants (main-owned snapshot), and the isolation list in test/isolation.test.ts (herdr-client gains `node:net`).

**Interface:**
- `herdr-client.ts` adds one port, `HerdrEventSource`: `watch(paneIds: string[]): void` (replaces the watched set) and `close(): void`. It is created as `nodeHerdrEvents(opts, { onEvent(e: HerdrEvent), onState(s: "live" | "unavailable") })`. `HerdrEvent = { paneId, agentStatus: string | null }`.
  - The adapter reads the socket path from the `socket:` line of `herdr status server`, which goes through the existing exec. It opens a unix socket and sends one `events.subscribe` request with one `{type: "pane.agent_status_changed", pane_id}` entry per watched pane. It expects `subscription_started`, then reads newline-delimited JSON.
  - A changed pane set means a new connection with the new set; that makes no assumption about a second subscribe on the same connection.
  - An empty set means no connection.
  - The adapter never throws. Anything refused, dropped or unreadable is reported through `onState("unavailable")`.
- `parseHerdrEvent(line): HerdrEvent | null` is pure and tolerant. It ignores unknown fields and returns null for unreadable input or an id that is not explicit. It accepts the event name with dots or with underscores.
- `HERDR_EVENTS_BUILT_AGAINST = "0.9.5 / protocol 22"` records the herdr version.
- `managersLiveUpdates({ source, refresh, managerPanes, timers })` is the core driver, with `start()` and `stop()`.
  - After every refresh it calls `source.watch(managerPanes())`.
  - An event for a watched pane schedules one refresh per pane, debounced by `EVENT_DEBOUNCE_MS = 250`. An event for an unwatched pane is dropped before any read.
  - On `unavailable` it polls every `MANAGERS_FALLBACK_POLL_MS = 15_000` and reconnects with backoff (1 s, 2 s, 4 s, ... capped at 30 s, reset on `live`).
  - `refresh` is `refreshManagers`. Its in-flight sharing stays, and so does the transcript throttle: a status change already makes `factsFor` re-read only that pane's transcript.

**Hidden behind it:** the socket, the framing, the subscribe handshake, re-subscribing when panes change, the debounce, the backoff and the fallback poll. `managers-rail.ts` only wires `start` and `stop` in place of its `setInterval`.

**Seam:** `HerdrEventSource` is a port at herdr, which is a true external. It has two adapters: the `node:net` one in the app and a fake in tests. The timers are injected (vitest fake timers). The renderer is unchanged: every event is a status change, so the snapshot's `state` changes, the existing `managers:changed` push fires, and the open page already reloads on each push.

**Alternatives rejected:**
- `herdr agent wait` per pane: one child process per manager, no burst control, and it still needs a fallback.
- A shorter adaptive poll (for example 1 s): it reads `pane list` every second all day and is still not event-driven.
- A new `managers:pageChanged(key)` IPC: not needed while every event changes the snapshot.

**Tests:** `parseHerdrEvent` tolerance. The driver with a fake source and fake timers:
- an event for a manager pane gives one refresh after a burst;
- an unrelated pane gives no refresh and no transcript read;
- unavailable switches to the 15 s poll;
- a drop reconnects with backoff, and `live` resets the backoff.

Optionally, the adapter's framing against a local `net` server in a tmp dir (not herdr). No live herdr in tests, and no tests are deleted.

**Open questions:** see below.

## Open question for you

**While the subscription is live, what backstop poll should run?** A new manager pane can only be found by `pane list`, because a subscription needs a `pane_id`.
- My default: 15 s in both modes. New-manager discovery goes from 5 s to at most 15 s, and existing managers update within about a second.
- The other option: keep 5 s while live, which means no regression in discovery but no load saving.
