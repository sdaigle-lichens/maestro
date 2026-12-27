# Report r368: 418-the-channel-age-out-and-gap-reports-drop-never-follow-a-link-out-of-the-channels-folder-and-drop-reports-each-path-exactly.md

- Task: 418-the-channel-age-out-and-gap-reports-drop-never-follow-a-link-out-of-the-channels-folder-and-drop-reports-each-path-exactly.md
- Written: 2026-12-27T22:32:31.853Z
- From session: maestro-c8f7eace

Outcome: done, not merged. Merge approval is asked of the user in the worker session.

Commit: 5c6a1bea9fdd4a8750df1ec5122d2ad4253e0585 on task-418, rebased onto main 81d9299a4630d6ea687af81f64b5bb30ca3eb4fa.

Verification: `pnpm verify` run by the user outside the sandbox: VERIFY PASSED, recorded GREEN. full verification green on it.
- Earlier run of the same commit inside the Claude Code sandbox: 22 failed, 12027 passed. The same 22 tests failed on main 81d9299a in the same sandbox. Files: advance-branch-218, docker-set-aside-388, herdr-events-363, pinned-image-prune-339, pinned-tools-339, user-settings-hidden-309.
- Linux-only cases of 416 and 418 not run (macOS host): the /proc/self/fd route is judged by reading only.

Delivered:
- sweep, acknowledgeGaps and gap-reports --drop act only through the no-follow helpers shared with 416's cleanup (no-follow-fs.ts).
- --drop compares full resolved paths; prints each left-alone path as typed.
- plugin 0.16.172, libs and mirrors regenerated, guard-design row 45 and channels.md updated.

Direction review m061: manager maestro-mgr-c569ec5f was not live and the send failed. Fallback to human review; the user approved.

Sweep time, 100 channel folders, before to after:
- builder (median of 15, about 1,200 files): nothing aged 26 to 49 ms; everything aged 66 to 124 ms
- test agent (median of 15): 15.8 to 40.5 ms; 31.2 to 78.5 ms
- reviewer (median of 11, 10 files per folder): 22.2 to 51.2 ms; 54.4 to 115.5 ms

Findings:
- Shared helper hardenings also reach worktree prepare and epic files: link root refused on macOS, mkdirNoFollow recheck, non-blocking read.
- Remaining limits, in row 45: macOS swap between last check and act; ordinary delivery (retire, unretire, retireScope, lane reads) still by path.
- A .claude/channels that is itself a link is no longer swept. A hard-linked gap report is kept, not listed, not dropped.

Suggested follow-up: handoff-channels.ts:480-481, isGapReport comment stale since 416 (says sweep's age cap removes a gap report). Comment only. No ticket created.

Post-mortem: no item recorded.
