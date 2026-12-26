# Epic: token-saving

## Goal

Cut the context the maestro plugin loads into Claude sessions (skills, agents, hooks, MCP, needless steps) without losing clarity or edge-case handling.

## Scope

In: skills, agents, hook output, report seeds, the epic MCP server, needless steps, and the follow-ups they raise. Out: project rules.

## Decisions

- Quality bar: every task reports each instruction it removes, with where it still lives or why it is safe to drop. No edge case is lost. A test pinning wording changes only when the rule it guards survives.
- 393 skill edit (user approved, 2026-12-22): 393 also edits workers-and-landing (SKILL.md, sub-concepts/container.md); 396 rebases on it.
- General hold: dropped by the user (2026-12-21). Merge turns and merges follow the merge plan without waiting for the user's go; every approval rule still applies.
- Version: origin/main publishes 0.16.153 (seen 2026-12-24); later merges are local until the user pushes. Each task bumps the plugin.json patch on its branch; a merge turn that brings in a sibling's equal or higher bump re-bumps above it.
- Shared files: generated libs and mirrors are resolved with `pnpm refresh:runtime` in the worker's worktree, never hand-merged.
- Post-mortem follow-ups (user, 2026-12-21): 386 (p080/p082 stale view; record shape: numbered files, q048), 387 (p076 no-follow host writes; stamp helper fixed and guarded), 388 (p078/p081 config.lock: diagnose, one-call host merge, 282 stop narrowed, draft-config-lock folded in), 389 (p074 test step rule; FAIL wording repo-only), 390 (381 base commits in one plain file). Plan-reviewed, F1–F11 closed.
- Still open for the next manager (2026-12-24): the user's live herdr restart check of 394 (steps and limits: `.claude/maestro-tasks/notes/394-herdr-restart-channel-flag.md`; needs `manager_channels: true`, an installed plugin of 0.16.153 or later, and a session started with the channel flag). The stash `maestro-merge-task-395` holds an original edit of the user: never drop it.
- Deferred (user, 2026-12-24), no ticket: (1) enforcing a worker question left as plain text in its pane (398's gap); reopen if a worker does it again now that 398 is in. (2) the fallback watch leaving `.git/config.lock` on Linux; reopen if the live 394 check shows the doorbell does not survive a herdr restart, or the lock blocks a step again. Draft ticket text: `.claude/maestro-tasks/notes/394-herdr-restart-channel-flag.md`.
- 351 follow-up (manager, 2026-12-24, q075), no ticket: five comments still say `reviewer-cold`: `apps/maestro/src/core/fork-template.ts:3`, `apps/maestro/src/core/channel-write-guard.ts:26` and `:71`, `plugins/maestro/scripts/maestro-workflow-drift.cjs:26` and `:39`. The next task that changes one of these files corrects them; no behaviour depends on them. Also open from r315: `forkable-agents.ts` is used only by its test; the step guard's fallback when its lib fails to load is untested; `workflow-canvas.tsx` is 1,937 lines (advisory limit 1,500); the `installing-maestro` skill may need a row for `maestro-agent-step-guard.js` and the `maestro-generated-agents` lib (the user's edit).
- Context measurement (user, 2026-12-25), 403 to 405, plan-reviewed: measure on demand first. No session-end hook, no stored records and no change to `metrics.json` until the user has seen 405's output on a real manager and worker session and decides whether automatic recording is worth building. Further trims are chosen from that output.
- 407 (post-399-fixes, n005) runs in parallel with 403 to 405 and shares plugin.json's version, the generated libs and mirrors, and possibly maestro-task-status.cjs. No blocker: whichever merges later brings in main, rebuilds and takes the next free patch.
- Hold (user, 2026-12-25): no worker for 403 to 405 starts until the post-399-fixes hook fix, 401 and 402 have merged. The hook fix is 406; the `blockedBy` edges cover 401, 402 and 406. Before the first Docker worker starts, the worker image and the installed plugin must also be refreshed with 406 (n002). Done per n003: 406 merged as cb69a7c4 (0.16.156), image rebuilt, guards checked in workers 401 and 402. 401 (a97f042e) and 402 (e9000df6) merged too, main is at 0.16.158 (n004): the hold is over. The user updates the installed plugin and image to 0.16.158 before the first worker starts. On a later plugin update, update both the user-scope and project-scope installs before rebuilding the image.
- Settled decisions and merged rows (tasks 278 to 396, 398, and 351): see EPIC-decisions.md.

## Merge plan

Base: `main` for every task.

| Order | Task | Shared surfaces | Notes |
| --- | --- | --- | --- |
| 1 | 404 (no more false 0 percent readings) | plugin.json, generated libs and mirrors | After 401 and 402. Moved ahead of 403 (manager, r321): finished first, level with main. |
| 2 | 403 (shorter `show` and `ready`) | plugin.json, generated libs and mirrors | After 401 and 402. Brings in 404, rebuilds, takes the next version. |
| any | 405 (context report script) | none | After 401 and 402. Repo-only: no version bump. |

Version: whoever merges bumps plugin.json (patch) and rebuilds the libs. 384 is parked (p086 folded into it).
