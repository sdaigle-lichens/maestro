# 454 commit request

## Changed
- 39 files on task-454: core (new checked-send.ts, session-reply.ts, reply-pending.ts; herdr-client.ts, live-sessions.ts, manager-page.ts, worker-conversation.ts, manager-completions.ts, contracts.ts), main (ipc.ts, managers-rail.ts, session-logs.ts), preload, shared/ipc.ts, renderer (reply box, worker chat, session and manager routes, utils), 7 new test files, isolation test, tsconfig.web.json
- Skills: managers-rail, workers-and-landing manager-page.md, guard-design guarded-files.txt (4 modules added)
- plugins/maestro/docs/app/session-and-log.md; plugin.json 0.16.190 -> 0.16.192 (local main is at 0.16.191; bump again if main moves)

## Did
- @backend: shared checked send; new channels sessions:reply and sessions:completions keyed by the session ref, never a pane id; Docker send through pane run after both container-name checks.
- @frontend: reply box replaces "Read only" on worker tabs and other sessions; waiting rows, the slash-command rule, drafts per chat, Docker one-line note, manager-not-told hint.
- Cold review: round 1 FAIL (process-info shape, added "--"); fixed and passed.
- @test: found a --name after the image accepted; fixed and passed. 108 new tests across 7 files.
- @reviewer: SUCCESS. @scribe: docs current after the plugin doc fix.

## Deviations from the ticket
- None. Gaps: no component (DOM) tests for the reply boxes; no live herdr check; the fixed docker run option list refuses Docker replies if the launcher adds an option.

## Verified
- Commit: not made yet. HEAD 0dd784a2c385f558e68fafbc167e09ab1eb37ec7, final tree 9dbd402ccd88f35ee3d9c9e9c8ba5fd17e8e31d4 (write-tree of a copied index after git add -A).
- `just affected-tests` on that tree: 479 files, 11648 passed, 0 failed, 21 skipped. `just typecheck`, `just lint` and `just check` green (agents' runs).
- No sandbox-covered path changed.
- full verification left to the landing.

## Hand checks for the user
- One reply to an other session.
- One reply to a host worker, if one runs.
- One reply to an idle Docker worker, including one text starting with a dash.
