# Report r060: 445-the-app-shows-the-approve-and-reject-buttons-even-when-a-numbered-list-is-on-screen-above-the-approval-menu.md

- Task: 445-the-app-shows-the-approve-and-reject-buttons-even-when-a-numbered-list-is-on-screen-above-the-approval-menu.md
- Written: 2026-12-30T14:33:59.831Z
- From session: manager-sidebar-445

Outcome: done
Task: 445-the-app-shows-the-approve-and-reject-buttons-even-when-a-numbered-list-is-on-screen-above-the-approval-menu.md
Commit: 778d315726fab8d75964d3f81d75400067e279a0 on task-445 (base c23552d4e0ad83416e0582f76bb8276064e22936)
Ran on its tree (b799b8ed, identical to the commit's content): just affected-tests: 443 files, 11016 passed, 0 failed, 21 skipped; just typecheck, just check, lint pass. full verification left to the landing.
Reviews: manager on-track (m016); cold review success (guarded manager-menu.ts, manager-page.ts); reviewer success.
Findings:
- Replay: recording 1 (done): status alone stopped the buttons. Recording 2 (idle): status; replayed as blocked, the two "1." lines. Both now Approve=1/Reject=2, recording 2 also with the numbered question above.
- Badge source: the pending marked question in the transcript (tooltip "from the transcript").
- Older fixtures changed to the real layout: manager-menu-269, managers-435 (lacked Ask block/footer/closing rule); manager-page-269 idle test now empty transcript. Reply/pick tests, 436 fixtures, permission tests unmodified.
- Known limit: permission prompts blocked-only, whole screen; lifting it needs a real permission-prompt recording with herdr status. In managers-rail skill.
- managers.ts <-> manager-menu.ts mutual import (function-level only; accepted by both reviews).
- Pending question in transcript while menu open: not checkable in the container -> hand check.
Hand checks for the user: (1) pending question present in the transcript while the menu is open; (2) with a manager's numbered question on screen, Approve/Reject show in the app and a pick is recorded.
Suggested follow-ups: managers.ts:951 hard-codes idle/done instead of WAITING_STATUSES; manager-page-268/436 renderer page builders lack needsPerson/approvalPending.
Landing notes: no plugins/ change (no version bump). Touches .claude/skills/** and apps/maestro/.claude/skills/** (host-run-change at merge). Parallel with 442 (shared manager files/docs).
Post-mortem: test agent first ended HANDOFF with a path (resumed for a label) and reported the base tree id; main session re-ran affected-tests on the real tree.
