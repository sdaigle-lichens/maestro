# Epic: manager-worker-messaging

## Goal

A worker's report reaches its epic manager promptly, even when the manager is idle, without a user-started loop or text typed into the manager's input; manager-to-worker messages stay reliable

## Scope

Depends on epics: none (builds on containerized-workers' inbox, `watch` and herdr pane messaging, all merged).

Covers:
- How a worker's report (`maestro-epic.cjs report`, `approval-request`, `note`) wakes the manager session, for Docker and host workers.
- Retiring the manager's background `watch` / Monitor arming and its re-arm rules, and the user-started inbox-ping loop, once a replacement is proven.
- Whether host workers keep `SendMessage` as a second report path or use the inbox only.
- Manager-to-worker delivery (`herdr pane run "[manager message] ..."`): kept as is unless the work shows a problem, including text landing in a pane while the user types.

Out of scope: the approval rules (approvals still come only from the user's recorded answers or the manager's `approve` record); container isolation (no herdr socket, host port or new mount in the container).

Expansion: deferred — the user wants more thinking first (2026-12-05). The design below is a starting point, not a decision; run its unverified checks before expanding into tasks.

## Background (from containerized-workers, 2026-12-04/05)

- Background Bash `watch` and Monitor notifications reached the manager up to an hour late (delayed, not lost) on tasks 231 and 233; the user's "you got a message" was the only timely signal.
- Workaround in use: `/tmp/claude-501/inbox-ping.sh <slug> <manager pane>`, started by the user in a separate herdr tab, re-runs `watch` and types `[epic inbox] rNNN arrived ... not the user` into the manager's pane. It worked at once on 233, but needs the user to start it, arrives as typed text and can collide with the user's typing. The manager cannot start it itself: the auto-mode classifier denied typing into its own pane as undermining oversight.
- Workers receive manager messages reliably: `herdr pane run` types into their pane and starts a turn.

## Candidate design (design agent report, 2026-12-05, not adopted)

- A small stdio MCP server in the maestro plugin (`plugins/maestro/.mcp.json`), declaring the `claude/channel` capability like design-studio's channel. The manager calls one tool (e.g. `watch_epic(slug)`) when opening an epic; the server polls the inbox every ~5 s (reusing `newInboxAnnouncements()` in `apps/maestro/src/core/epics.ts`) and emits a channel event per new unacknowledged entry. The event carries only ids and the file path, never report text, and never declares the permission-relay capability.
- Cost: the manager must start with `claude --dangerously-load-development-channels plugin:maestro@<marketplace>` and confirm a dialog each launch; Team/Enterprise orgs need `channelsEnabled`.
- Main risk: a session started without the flag drops events silently. Mitigations: the tool's result also lists what is waiting; the manager skill checks the startup notice; optionally a Stop hook refuses to end a turn with unacknowledged entries.
- Fallback if channels are blocked: a background `asyncRewake` Stop hook running `watch --once` (one-shot, has a timeout, needs a per-session lock).
- Rejected: Monitor/background `watch`, the relay loop, the manager typing into its own pane, a herdr socket in the container, a webhook the container posts to, SendMessage for containers, FileChanged / Notification hooks, scheduled polling, Remote Control.

## Unverified, check before expanding

1. A channel event wakes a long-idle manager promptly (cheapest: a session with the design-studio channel, idle 30+ minutes, then Make real; time the response).
2. A half-typed draft survives an injected channel event.
3. Whether the server can tell it was registered as a channel (to catch the silent drop).
4. The development-channels flag accepts two plugin entries (maestro and design-studio).
5. The watch tool runs without a prompt in auto mode, or needs an installer-written allow rule.
6. For the fallback only: the asyncRewake timeout ceiling and its delivery speed.

## Decisions

- 2026-12-05: split out of containerized-workers' post-mortem as its own epic at the user's request; deferred for more thinking. The inbox-ping loop remains the workaround meanwhile.
