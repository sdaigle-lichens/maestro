# Report r029: 296-the-epic-doorbell-s-events-are-valid-json-rpc-messages-so-claude-code-delivers-them-and-the-manager-wakes-up.md

- Task: 296-the-epic-doorbell-s-events-are-valid-json-rpc-messages-so-claude-code-delivers-them-and-the-manager-wakes-up.md
- Written: 2026-12-12T18:58:51.450Z

Task 296 is done. Commit cd57465c on local main (not pushed), plugin 0.16.56 (main is now at 0.16.57 after 297).

## What changed
- `maestro-epic-channel.cjs`: `send()`, the only writer to stdout, stamps `jsonrpc: "2.0"` on every message. Protocol version handling is unchanged.
- Both 246 doorbell test files use one shared reader, `apps/maestro/test/helpers/json-rpc-lines.ts`, which checks every line the server writes. One new test covers a reply, an error reply and an event.

## Evidence
- Old server: 6 failed, 7 passed. The check caught report, note and review events.
- Fixed server: doorbell and parity tests, 57 passed. Typecheck, lint and format check passed.
- Full suite: this session never completed one. The user reports that task 295's run in the same checkout, which contained these changes, was green.

## Live check: passed on 2026-12-12, Claude Code 2.1.346
Run against a scratch epic with the plugin loaded from the checkout (`--plugin-dir`, channel `plugin:maestro@inline`), with no fallback watch requested. Each session called `watch_epic` and went idle before a new note was sent from another session.

| Session | Note sent (UTC) | Event logged | Turn started by itself |
|---|---|---|---|
| Fresh | 17:34:30 | 17:34:35 | 17:34:35 |
| Resumed | 17:36:44 | 17:36:47 | 17:36:47 |

Both logs show `Channel notifications registered`, and both turns have origin `peer`, not `human`.

## Still unproven
The INSTALLED plugin has not been checked. Until this is pushed and the plugin updated, installed copies at 0.16.55 still have the bug. Task 247 (retire the fallback watch) is now ready, but should wait for the check below.

## Live check on the installed plugin (user, on the host)
1. Push, update the plugin, and stop any fallback `watch` on the epic.
2. Start a fresh session: `claude --dangerously-load-development-channels plugin:maestro@maestro --debug-file /tmp/doorbell.log`
3. Call `watch_epic` with the epic slug and let the session go idle.
4. From another session, add a NEW note or report to that epic. A `<channel source="epic" ...>` event must start a turn by itself. `Channel: ON` is not proof.
5. If it does not, look in the log for `Channel notifications registered` and for a `Connection error` of the epic server.
6. Repeat in a resumed session (`--resume`, new log file).
7. Only after an event has really arrived, clear the false record: `maestro-epic.cjs channel-blocked manager-worker-messaging --clear`. It has not been cleared yet.
