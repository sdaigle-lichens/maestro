# Report r085: 454-reply-to-other-sessions-and-to-workers-from-their-chat-in-the-app.md

- Task: 454-reply-to-other-sessions-and-to-workers-from-their-chat-in-the-app.md
- Written: 2026-12-31T02:05:35.607Z
- From session: manager-sidebar-454

Outcome: done
Task: 454-reply-to-other-sessions-and-to-workers-from-their-chat-in-the-app.md
Commit: cbddd200de4f8e3489583aab5ab7ee9919ca6a28 on task-454 (base 0dd784a2c385f558e68fafbc167e09ab1eb37ec7); tree 9dbd402ccd88f35ee3d9c9e9c8ba5fd17e8e31d4.
Ran: just affected-tests on that tree: 479 files, 11648 passed, 0 failed, 21 skipped (main session). typecheck, lint, check green (agents). No sandbox-covered path changed. full verification left to the landing.
Path: @backend, @frontend, manager review m023 on-track, cold review (round 1 FAIL: process-info shape, added "--"; fixed; passed), @test (found --name after the image accepted; fixed; cold re-review passed; 108 new tests in 7 files), @reviewer SUCCESS, @scribe (published doc fixed by @frontend, plugin.json 0.16.192; re-reviewed SUCCESS).
Findings / doubts: no DOM tests for the reply boxes; no live herdr check; the fixed docker run option list refuses every Docker reply if the launcher adds an option; the first foreground process is taken as the front program (per m023); a worker tab whose conversation can't be read shows no waiting rows; plugin.json needs another bump if main moves past 0.16.191 before the merge.
Version rule for the merge turn: any change under plugins/<name>/ bumps its plugin.json patch above the default branch's.
User hand checks: one reply to an other session; one to a host worker if one runs; one to an idle Docker worker, including one text starting with a dash.
Post-mortem: p045, p046, p047, p048, p049.
Suggested ticket changes: none.
