# The epic doorbell's events are valid JSON-RPC messages, so Claude Code delivers them and the manager wakes up

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Epic manager-worker-messaging. The doorbell server (246) never wakes a manager, because every channel event it sends is missing the required `"jsonrpc": "2.0"` field. Its replies to requests have the field; the `notifications/claude/channel` event does not. Claude Code therefore rejects the event as an invalid message and logs a connection error for the server, and nothing reaches the session.

Proven on 2026-12-12 on Claude Code 2.1.346, with a debug log of a fresh session started with the channel flag: the server connected, the log said `Channel notifications registered`, `watch_epic` completed, and 22 ms later Claude Code logged `Connection error ... expected "2.0" ... path jsonrpc`. No event arrived although one entry was waiting.

Fix the server so that every message it writes carries the field, whatever its kind, rather than only patching this one event. The doorbell tests missed the bug because they pick events out by method name and never look at the rest of the message. Both doorbell test files have their own reader of the server's output, and only the QA file covers note and review events: make both readers (or one helper they share) check every line the server writes, so a message of any kind without the field fails the suite.

The protocol version is not part of this task. An earlier draft suspected that the server agrees to a protocol version that cannot carry channel events. A second debug log, with `MCP_PROTOCOL_NEGOTIATION=auto`, showed the server agreeing on 2025-11-25 and registering as a channel, so the version handling stays as it is.

Code, tests and a plugin version bump. Out of scope: retiring the fallback watch (247), the server's instructions text (278), and any organization or managed setting.

## Acceptance criteria

- [ ] Every message the doorbell server writes (a channel event, a successful reply, an error reply) has `jsonrpc` set to `"2.0"`
- [ ] The readers of both doorbell test files (or one helper they share) check this on every line they receive, and the report shows that check failing on the old server code and passing on the new
- [ ] The existing 246 doorbell tests pass
- [ ] Full suite, lint, typecheck and parity test green, plugin version bumped (patch)
- [ ] The done report gives the user the live check to run on the host after updating the plugin: in a fresh session, then in a resumed one, each started after the update with the channel flag and a debug log file and with no fallback `watch` running, call `watch_epic`, let the session go idle, then have another session add a NEW note or report to that epic, and see the `<channel source="epic" ...>` event start a turn by itself (`Channel: ON` is not proof); if it does not, look in the log for `Channel notifications registered` and for a `Connection error` of the epic server
- [ ] The live-check steps end with clearing the false `channel-blocked` record this bug caused (`maestro-epic.cjs channel-blocked <slug> --clear`), only after an event has really arrived
- [ ] The report says plainly that the doorbell is unproven until that live check passes

## Touched surfaces

- plugins/maestro/scripts/maestro-epic-channel.cjs (shared with 278, which changes its instructions: merge order by readiness, the later rebases)
- apps/maestro/test/core/epic-doorbell-246.test.ts and epic-doorbell-246-qa.test.ts
- plugins/maestro/.claude-plugin/plugin.json (version: shared with every plugin task; whoever merges bumps). Parallel OK with 252, 278 and 288: the first ready merges first, the later one rebases and takes the next patch version

## Blocked by

None — can start immediately

## Manager direction

- Containers do not share the test queue yet (task 295), so two full runs at once overload the machine. While you build, run only targeted tests (the doorbell test files and the parity test). When you need the full suite for the done report, send the manager a question first and wait for the go-ahead.
