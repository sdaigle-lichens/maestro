# 459 manager review, round 1 (direction)

## Goal
Blocked workers and other sessions show the permission prompt card with Allow once / Deny, using one shared card on all three pages. Several waiting calls get buttons only for a recorded Bash block whose whole command matches exactly one waiting call.

## Deviations
- Lock after click: the card unlocks only when a read brings a *different* screen. The ticket says "until a fresh read". A refused or failed press on an unchanged screen stays locked, so the user answers in herdr.
- An other session that is a Docker worker gets no card at all. The ticket says Docker workers show the text only until the host check passes. Their worker tab does show the text only.
- contracts.ts, main/ipc.ts and shared/ipc.ts are over 1,500 lines and were not split. Task 456 is editing ipc.ts in parallel, and this change adds only a few lines to each.

## Decisions
- New core module session-prompt.ts, plus one channel `sessions:answer` (typed session reference, allow|deny, the screen the user saw). No pane id is accepted from the renderer.
- Docker buttons are off (DOCKER_PANE_KEYS_CHECKED=false) until the host check (question q013) is recorded as passed.
- The manager's answer now uses the same order: transcript, fresh pane lookup, screen read last.
- With several calls waiting, a fresh screen with no recorded block is refused as "unrecognised", not "changed". No key is pressed either way.

## Touches
core: session-prompt.ts (new), manager-menu.ts, manager-page.ts, plus the reply and contracts files. main/preload/shared ipc. renderer: the shared prompt card, worker-chat, the session and manager routes, the manager-page utils, dev-stub.

## Sibling impact
456 shares main/ipc.ts, preload and shared/ipc.ts. Whichever lands second brings in main.

## Questions
1. Keep the stricter unlock (only on a changed screen) or unlock on any fresh read?
2. A Docker worker under Other sessions: no card (as built), or the text-only card?
3. q013: the Docker send-keys host check is still pending.
