# Report r036: 414-the-manager-page-can-send-a-message-while-the-manager-is-working.md

- Task: 414-the-manager-page-can-send-a-message-while-the-manager-is-working.md
- Written: 2026-12-27T12:17:49.892Z
- From session: manager-sidebar-414

# 414 done report

**Outcome:** done. A person on a manager's page can send a reply while the manager works. A pinned question's options can be picked only while it waits. Blocked and not-in-herdr refusals are unchanged, judged again at send time, with nothing typed and the draft kept.

**Commit:** 6cb04dfe89b8bd6d985e11596ac681a4a3d0c92e on task-414 (base 4ab1b262).
**Run on it:** just typecheck passed. vitest test/core/managers.test.ts, test/core/manager-page-269.test.ts, test/renderer/manager-page-268.test.ts, test/renderer/manager-menu-269.test.ts: 210 passed, 0 failed. Maestro prettier check and eslint clean. These ran on the tree that was then committed unchanged.
**Full verification left to the landing** (the tested run in the merge turn).

## Reviews
- Manager review m008: on-track. The label was reworded to say only what is known: "Sent (while the manager was working) · no confirmation yet that it was read".
- Cold review of the guarded manager-page.ts (guard-diff-check printed cold-review): SUCCESS. Its finding 2 was fixed: pickManagerOption now looks the pane up in herdr again as the last step before typing. Working, blocked and not-live are refused; a different pane or session is `changed`. The cold reviewer re-checked the fix: SUCCESS.
- @reviewer: SUCCESS, twice (the second time after the fix).

## How a mid-turn message is recorded (notes/414-mid-turn-transcript.md)
- While queued: a `queue-operation` `enqueue` line. getSessionMessages drops it (no uuid, type not read).
- Absorbed during the turn: `queue-operation` `remove` (`reason: absorbed_mid_turn`), then an `attachment` entry of type `queued_command`. The reader never returns attachments, so the app never sees it.
- Still queued at turn end: dequeued and submitted as the next prompt, so it is expected as an ordinary `user` row. This is unverified on disk.
- **How it was checked:** the SDK 0.3.241 source (the parser, the chain builder and the final filter), the bundled claude binary's handling of queued_command, and this worker's own transcript. That transcript shows the same queue and absorption lines for harness events, but not for a human-typed prompt. No live claude probe was run and no herdr was used.
- **What the app shows:** the waiting row comes from the app's own state, for one manager while its page is open. It is replaced one to one by a matching transcript `user` row (same trimmed text, timestamp no earlier than the send), so it never shows twice.
- **What it cannot show:** that the manager read a message it absorbed mid-turn. That row stays until the page closes, and its label never claims "read" or "unread". The managers-rail skill states this limit.

## Hand check for the host (not done here: no herdr or live manager in the container)
1. With a live manager working a turn, send a message from the app's manager page. Confirm it reaches that manager exactly once (herdr agent prompt into a working agent).
2. Look at that session's .jsonl: confirm the `queued_command` attachment if the message was absorbed, or a `user` row if it was submitted at turn end. Confirm the app's row turns into a reply in the second case.

## Findings
- ManagerReplyResult changed shape: `ok` now carries `state` and `sentAt`, and the 'working' reason is gone. A new IPC `managers:pick` was added. Any other epic task that reads the reply contract must follow.
- Option picks also add a row (the manager allowed it).
- Not unit-tested, because there is no component or Electron harness: the two components, the route effect that drops matched rows, and the managers-rail.ts adapters. Their decisions go through helpers that are tested.
- A window remains between the last herdr lookup and herdr typing (herdr refuses a blocked agent but not a working one).

## Post-mortem
- p013: the cold review step was not triggered after the manager review (no RUN: line was printed, and the orchestrator went to @test). The manager rejected the first commit request (r034) for it, and the cold review then found a real race.

## Suggested ticket changes
None.
