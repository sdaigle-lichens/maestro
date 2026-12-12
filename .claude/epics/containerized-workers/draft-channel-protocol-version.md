> **Superseded (2026-12-12).** The `manager-worker-messaging` manager reports that a debug log showed Claude Code
> negotiating 2025-11-25, registering the channel, then rejecting our event because it lacks `"jsonrpc": "2.0"`. The
> cause below did not produce the failure seen. That epic owns the ticket. The version echo is still untested.

# DRAFT, not in the queue: the epic doorbell server answers with an MCP protocol version it supports

Drafted on 2026-12-11 at the user's request. Nothing can start it.
Epic: `manager-worker-messaging`, NOT `containerized-workers`: it owns the doorbell (`246`, `247`). The user agreed on
2026-12-11 to send this to that epic's manager, who writes the ticket.

## What to build

The doorbell server (`246`) should wake a manager when a worker's report arrives. On 2026-12-11 a manager session was
started with the channel flag, the server connected, its tool worked and it said `Channel: ON`. No event arrived: a
test note and a review request both came only through the fallback watch.

One cause to fix: the server answers the MCP `initialize` request with whatever protocol version the client offers.
Claude Code's channel docs say it doesn't register a channel server that negotiates version `2026-07-28`, and that
events for an unregistered channel are dropped without an error. If Claude Code offers that version, our server agrees
to it and the doorbell goes silent. **Assumed, unverified:** which version Claude Code 2.1.346 offers. A probe hung.

The organization policy is an unlikely cause here. The "blocked by org policy" line recorded in `247` (2026-12-05) was
on the user's WORK computer. The failure above is on their PERSONAL computer, where the user saw no such line. The
live check should still rule it out, because no code change could fix it.

1. The server has a list of protocol versions it really supports. It answers with the offered version when that is on
   the list, and otherwise with its newest supported one, as MCP expects. `2026-07-28` is not on the list.
2. The `watch_epic` result states the offered and the agreed version, so a silent doorbell can be diagnosed without a
   debug session.

Code, tests, the skill text that describes the doorbell's diagnosis, the regenerated copies and a plugin version bump
are in scope.

Out of scope: retiring the fallback watch (`247`), and changing any organization or managed setting.

## Acceptance criteria

- [ ] Offered `2026-07-28`, or an unknown version, the server answers with its newest supported version (test)
- [ ] Offered a supported version, it answers with that version; offered none, it behaves as today (tests)
- [ ] `watch_epic` shows the offered and agreed versions (test)
- [ ] The existing `246` doorbell tests pass
- [ ] Full suite and parity test green, plugin version bumped
- [ ] The done report gives the user the steps for the live check: update the plugin, restart a manager with the channel flag and `--debug`, send a test note from another epic, see whether it arrives as a channel event, and if not, what to look for in the debug log (organization policy, or not registered)
- [ ] The report says plainly that the doorbell is unproven until that live check passes

## Touched surfaces

- plugins/maestro/scripts/maestro-epic-channel.cjs and its tests (epic-doorbell-246*.test.ts)
- plugins/maestro/skills/maestro-manager (doorbell section): shared with 288 and probably 252
- plugins/maestro/.claude-plugin/plugin.json (version): shared with every plugin task
- 278 also plans to change this server's instructions text: settle the merge order when this is written

## Blocked by

- 288 (shared manager skill text and plugin version)
