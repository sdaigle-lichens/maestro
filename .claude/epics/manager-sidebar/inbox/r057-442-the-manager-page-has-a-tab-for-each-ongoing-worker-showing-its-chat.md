# Report r057: 442-the-manager-page-has-a-tab-for-each-ongoing-worker-showing-its-chat.md

- Task: 442-the-manager-page-has-a-tab-for-each-ongoing-worker-showing-its-chat.md
- Written: 2026-12-30T04:16:55.716Z
- From session: manager-sidebar-442

Outcome: done
Task: 442-the-manager-page-has-a-tab-for-each-ongoing-worker-showing-its-chat.md
Commit: fdb2dad7ffeaa127067d58a2590ee04726d08449 (branch task-442, base 6c8fc921)
Ran on it: just typecheck pass; just affected-tests 444 files, 11044 passed, 0 failed, 21 skipped (tree b9fabac9 = committed content); just lint + just check pass (reviewer). full verification left to the landing (merge turn tested run).
Steps: backend, frontend, manager review (m014 redirect, m015 on-track), cold review x2 (pass), test x2, reviewer pass, scribe. q006 answered and implemented (Launch prompt label; manager's own pane refused).
Version rule: plugin bundles regenerated, unchanged (only worker-delivery.ts in a plugin graph, export added): no plugin.json bump.
Host-run change: commit touches .claude/skills/** (managers-rail, manager-page sub-concept, guarded-files.txt).
Known limits (accepted): "[manager message]" prefix decides the manager label; host transcripts get no link/size check of our own; a person typing the exact launch command first shows as "Launch prompt"; resume sends no prompt; tab row hidden with no unfinished worker.
Test gaps: no DOM harness for renderer tabs or the IPC adapter; Docker cut-transcript read through loadWorkerConversation untested.
File size: core/contracts.ts +77 (3112 lines) and core/agent-sdk.ts +31 not split (shared contracts split out of scope; advice-only rule). Suggest a follow-up task to split contracts.ts by concern.
Sibling boundary: manager-menu.ts and manager-page-269 / managers-435 tests untouched (445).
Hand checks for the user: tabs appear and go as workers start and finish; a Docker worker's chat updates while it works (~5 s); "Open in herdr" goes to the right pane; header in wide and narrow windows with several workers.
Post-mortem: p019, p020, p021, p022, p023.
