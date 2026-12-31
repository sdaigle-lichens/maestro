# Report r094: 455-a-picked-answer-leaves-the-manager-s-chat-at-once-and-can-t-be-sent-twice.md

- Task: 455-a-picked-answer-leaves-the-manager-s-chat-at-once-and-can-t-be-sent-twice.md
- Written: 2026-12-31T14:02:05.492Z
- From session: manager-sidebar-455

Outcome: done
Task: 455-a-picked-answer-leaves-the-manager-s-chat-at-once-and-can-t-be-sent-twice.md
Commit: 27c002f9e365d149e10b305e312960800802bd01 on task-455 (base 2ac479e4), 7 files, commit approval recorded at 2ac479e4.
Ran on the identical tree (write-tree 00ed04f1, now committed): `just typecheck` exit 0; `just affected-tests` 18 files, 604 passed, 0 failed; `just lint` and `just check` passed. 29 new renderer tests, 20 fail on base 2ac479e4.
full verification left to the landing (the merge turn's `tested` run).
Path: @frontend -> manager review m025 on-track -> @test -> @reviewer FAIL (debug console.log in the new DOM test) -> @test fix -> @reviewer SUCCESS -> @scribe.
Deviation (accepted m025): when the question's message isn't loaded, the "Sending…" row hides on a matching user row timed no earlier than the click (renderer clock), so it assumes the same machine's clock. Stated in the `visiblePendingRows` comment and the managers-rail skill.
Known leftovers: the new DOM test prints React act() warnings (not a blocker).
Unchanged: main, core, plugin, version, generated libs. No sandbox-skipped path touched.
Hand check for the user: pick an option on a live manager's page and see the list go at once.
Post-mortem note: the project's test agent ended twice with `HANDOFF: HANDOFF: success` (doubled prefix), unrouted both times (q012). The test agent fork is behind its template; worth a sync or prompt fix.
