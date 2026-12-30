Merge request: task 445, approval buttons for approval menus under idle or done, with lists above the menu

Branch task-445 at 1518780e89a007379b62414c0dcc46b37e998aa6 (task commit 778d3157, plus a merge of the handed default-branch commit 367cb39e that brought in only epic bookkeeping).

Tested: `pnpm verify` passed on 1518780e89a007379b62414c0dcc46b37e998aa6, the merged result (log .claude/logs/verify-20261230T143723.log). There was no SANDBOX SKIPS line, and no sandbox-covered path changed. Full verification is green on it.

What changes: the app now shows Approve and Reject for approval questions when herdr says blocked, idle or done and exactly one marked question is pending. It reads only the menu block at the end of the screen, so a numbered list above the menu no longer hides the buttons. While the menu is open the page and the badge say the manager needs you, and the reply box is disabled. Permission prompts are unchanged; that is a known limit, written in the managers-rail skill.

Needs your answer: the branch changes skill files (.claude/skills/guard-design, .claude/skills/workers-and-landing sub-concept, apps/maestro/.claude/skills/managers-rail), which the host reads.

Task 442 changes the same manager files and docs. Whichever lands second merges the other.

Hand checks after the landing: (1) the pending question is in the transcript while the menu is open; (2) with a numbered question still on screen, an approval shows Approve and Reject in the app and a pick is recorded.
