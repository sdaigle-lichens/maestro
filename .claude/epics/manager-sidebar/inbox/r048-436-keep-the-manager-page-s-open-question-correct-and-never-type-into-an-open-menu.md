# Report r048: 436-keep-the-manager-page-s-open-question-correct-and-never-type-into-an-open-menu.md

- Task: 436-keep-the-manager-page-s-open-question-correct-and-never-type-into-an-open-menu.md
- Written: 2026-12-29T16:37:28.046Z
- From session: manager-sidebar-436

Outcome: done
Task: 436-keep-the-manager-page-s-open-question-correct-and-never-type-into-an-open-menu.md
Commit: b0a95ce8ae2fea23a0cac598e39aa211882f4967 (branch task-436, on base 58e841304b090216a30dc8d467e5620c3ccde917)
Verified on it: just typecheck ok; affected vitest (9 files, 345 passed; cold-review file 8/8); just lint (secret scan, plugin version check) ok; just check ok. Full verification left to the landing.
Workflow: default + cold review (guard-diff-check: cold-review). Plan steps all done. Manager review m011 on-track. Commit approved (r047, user's recorded answer).
Loop-back: 1 round. @test found a screenMenuCheck defect (a menu cursor line under the input box's top rule read as no-menu); fixed in inputBoxIsLast; cold re-review and test round 2 passed.
Post-mortem: p018.
Deviations (accepted m011): options disabled for an unanswered menu question in the transcript; a reply never reads the transcript (screen check alone decides; pending-menu+clear-screen exception); guarded-files.txt gained manager-question-memory.ts; contracts.ts (3,035 lines) not split, only docs/reason lists changed; a numbered-list draft (❯ 1. …) is refused as a menu (safe direction).
getSessionMessages older view after a channel event: reproduced with the real SDK on a temp transcript (test in manager-question-436). Cause (parent-chain end selection) assumed, not traced.
Assumed, not captured: idle after a numbered pick; idle with a numbered question; approval and permission menus under a question (hand-built or reused from 269); no input box while a menu is open; herdr status while an approval menu is open; resumed session with an unanswered menu. Reported as assumed, not fixed.
Accepted limits (in skill): typed rejection reason closes a question; a reply absorbed mid-turn may leave the question on screen; a question from before a compaction is lost to an app opened later; an app opened during the older-view seconds has no memory yet; a menu can still open between the last check and the typing (window reduced, not closed).
Untested: managers-rail.ts main wiring of the bounded early re-read (Electron only; core functions tested); renderer refusal notice has helper tests only; pickNotice never cleared while the page stays open (minor).
Not updated: workers-and-landing sub-concepts/manager-page.md (menu check) — possible follow-up.
Plugin: no change, no version bump (no plugins/*/scripts/lib bundle contains the touched functions; version check ok).
User hand check: a question stays visible when a worker's message arrives; it disappears after an answer typed into a menu and stays after Approve or Reject; a pick is refused while an approval menu is open; a reply right after a pick is sent.
Commit note: git commit printed "Unable to create .../.git/packed-refs.lock: Read-only file system", but the commit and the task-436 ref were written.
