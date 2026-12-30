# Manager review, round 1: task 448

## Goal
Items 1-4 of the task: tooltips drawn outside the scrolling sidebar; rounded rectangles with name and state; a blocked-worker count badge; desktop notifications with sound and their two switches.

## Deviations
- The text colour on palette colours is now #000000, not #111827, so every palette colour reaches 4.5:1 contrast (#0284c7 only got 4.33). `managers-rail-267` test updated to match.
- None in scope: no guarded file changed; `just plugin-libs` left the libs unchanged.

## Decisions
- An event that happens while a window has the focus, or with notifications off, is used up: it is never shown later (the ticket doesn't say).
- A manager first seen after the baseline that is already blocked notifies (it was not in the baseline).
- Sidebar 180 px, no collapse control; the renderer reads other sessions' colour from a field core sends.

## Touches
- core: contracts.ts, live-sessions.ts, managers.ts, new manager-blocked-workers.ts, new manager-notifications.ts
- main: index.ts, ipc.ts, managers-rail.ts, new notifications.ts; shared/ipc.ts; preload/index.ts
- renderer: components/managers-rail.tsx, utils/managers.ts, utils/other-sessions.ts
- test: renderer/managers-rail-267.test.ts (expected colour only)
- Not yet: the new tests (@test), the skill docs (@scribe)

## Sibling impact
contracts.ts shared with the message-times task of this batch; the skill files are edited later by @scribe. 447: no shared files seen yet.

## Questions
1. Are the two notification decisions above the direction you want (focused or off: the event is dropped, not queued; blocked when first seen after the baseline: notify)?

Checks so far: `just typecheck` pass, `just affected-tests` 10984 passed, 0 failed, on base 195bfbf5 (uncommitted). Full verification left to the landing.

## Commit request (stop: commit, HEAD before commit 195bfbf5f21f344d06ce96caf219f6dec9f0f09c)

Message:
```
feat(maestro): sidebar name rectangles, visible tooltips, blocked-worker badge and manager notifications (task 448)

- Tooltips drawn outside the scrolling sidebar, on hover and keyboard focus
- Rounded rectangles with name and state; lone-task number and title; stable colours for other sessions computed in core
- Blocked-worker count badge from recorded workers and herdr pane status
- Desktop notifications with sound for new questions, approvals and blocked workers; on/off switches kept in userData
- jsdom 31.3.0 devDependency for opt-in renderer tests
- managers-rail skill and manager-page notes updated
```

Files (25, staged by path): `.claude/skills/workers-and-landing/sub-concepts/manager-page.md`, `apps/maestro/.claude/skills/managers-rail/SKILL.md`, `apps/maestro/package.json`, `apps/maestro/src/core/contracts.ts`, `apps/maestro/src/core/live-sessions.ts`, `apps/maestro/src/core/manager-blocked-workers.ts`, `apps/maestro/src/core/manager-notifications.ts`, `apps/maestro/src/core/managers.ts`, `apps/maestro/src/main/index.ts`, `apps/maestro/src/main/ipc.ts`, `apps/maestro/src/main/managers-rail.ts`, `apps/maestro/src/main/notifications.ts`, `apps/maestro/src/preload/index.ts`, `apps/maestro/src/renderer/src/components/managers-rail.tsx`, `apps/maestro/src/renderer/src/utils/managers.ts`, `apps/maestro/src/renderer/src/utils/other-sessions.ts`, `apps/maestro/src/shared/ipc.ts`, `apps/maestro/test/renderer/managers-rail-267.test.ts`, `pnpm-lock.yaml`, `apps/maestro/test/core/manager-blocked-workers-448.test.ts`, `apps/maestro/test/core/manager-notifications-448.test.ts`, `apps/maestro/test/core/manager-rail-names-448.test.ts`, `apps/maestro/test/main/notifications-448.ipc.test.ts`, `apps/maestro/test/renderer/managers-rail-448-dom.test.ts`, `apps/maestro/test/renderer/managers-rail-448.test.ts`.

Includes `apps/maestro/package.json` and `pnpm-lock.yaml` (jsdom, per q007): the host needs `pnpm install` after the merge.
Includes skill edits (`apps/maestro/.claude/skills/managers-rail/SKILL.md`, `.claude/skills/workers-and-landing/sub-concepts/manager-page.md`): the task file says these commit and merge stops go to the user.
Not committed: `.pnpm-store/` (1.1 GB, git-ignored, created in the worktree by the jsdom install; nothing needs it).
Checks: `just typecheck` pass; `just affected-tests` 11088 passed, 0 failed, 16 skipped, no SANDBOX SKIPS; reviewer: `just lint` and `just check` pass. Full verification left to the landing (the merge turn's `tested` run).

## Merge request (stop: merge, branch tip b74d2e9054f26b0fbb547aef3e04337cc56cb7e9)

Merge task-448 into main. Branch tip b74d2e9054f26b0fbb547aef3e04337cc56cb7e9: the merge of a8718953 (handed in the merge turn) into the approved commit cf073870. One conflict, in `.claude/skills/workers-and-landing/sub-concepts/manager-page.md`: both new sections kept (448's "Sidebar badge and notifications" and 449's "Chat row times").
Full verification green on it: `tested` ran `pnpm verify` on b74d2e90 (contains a8718953), VERIFY PASSED, log /Users/samuel-d/Documents/gits/maestro/.claude/logs/verify-20261230T220450.log.
Changes files the host runs (`.claude/skills/**`): needs the user's recorded answer (host-run-change).
After the merge: `pnpm install` on the host (jsdom 31.3.0 added). Plugin libs unchanged: no plugin.json bump.
Ignored path only in the worktree: `.pnpm-store/` (1.1 GB pnpm cache from the install; nothing needs it): delete it, or the user decides.
Hand checks left to the user on the Mac: tooltips fully visible, a real notification with sound, its click (also with no window open), the sidebar's look.

merge-plan:
```
MERGE-PLAN NEEDS task=448-the-sidebar-shows-names-in-coloured-rectangles-readable-tooltips-and-blocked-workers-and-a-notification-tells-you-when-a-manager-needs-you.md branch=task-448 into=main
BOOKKEEPING .claude/epics/manager-sidebar/EPIC.md -- the merge commits it itself, on its own
BOOKKEEPING .claude/epics/manager-sidebar/inbox/r069-449-every-chat-row-shows-when-it-was-said-and-the-terminal-screen-starts-collapsed-while-approve-and-reject-are-shown.md -- the merge commits it itself, on its own
BOOKKEEPING .claude/epics/manager-sidebar/inbox/r070-448-the-sidebar-shows-names-in-coloured-rectangles-readable-tooltips-and-blocked-workers-and-a-notification-tells-you-when-a-manager-needs-you.md -- the merge commits it itself, on its own
BOOKKEEPING .claude/epics/manager-sidebar/inbox/r071-448-the-sidebar-shows-names-in-coloured-rectangles-readable-tooltips-and-blocked-workers-and-a-notification-tells-you-when-a-manager-needs-you.md -- the merge commits it itself, on its own
BOOKKEEPING .claude/epics/manager-sidebar/post-mortem.json -- the merge commits it itself, on its own
BOOKKEEPING .claude/epics/manager-sidebar/state.json -- the merge commits it itself, on its own
BOOKKEEPING .claude/maestro-tasks/448-the-sidebar-shows-names-in-coloured-rectangles-readable-tooltips-and-blocked-workers-and-a-notification-tells-you-when-a-manager-needs-you.review.md -- the merge commits it itself, on its own
BOOKKEEPING .claude/maestro-tasks/status.json -- the merge commits it itself, on its own
BEHIND 0 main merges=clean
BLOCKER 1 ignored path(s) exist only in the worktree /Users/samuel-d/Documents/gits/maestro-task-448; merge refuses unless it is run with --accept-ignored
NOTE This is a Docker worker's task: its merge is the docker-merge exclusion, which is not in effect in this project, so it is part of the user's `!` line. /maestro-update writes the exclusion.
STEP 1 merge SANDBOX-BLOCKED: node /home/worker/.claude/plugins/cache/maestro/maestro/0.16.186/scripts/maestro-task-status.cjs --project /Users/samuel-d/Documents/gits/maestro docker-merge 448-the-sidebar-shows-names-in-coloured-rectangles-readable-tooltips-and-blocked-workers-and-a-notification-tells-you-when-a-manager-needs-you.md
```
