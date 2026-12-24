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
- 351 follow-up (manager, 2026-12-24, q075), no ticket: five comments still say `reviewer-cold`: `apps/maestro/src/core/fork-template.ts:3`, `apps/maestro/src/core/channel-write-guard.ts:26` and `:71`, `plugins/maestro/scripts/maestro-workflow-drift.cjs:26` and `:39`. The next task that changes one of these files corrects them; no behaviour depends on them.
- Settled decisions and merged rows (tasks 278 to 396, and 398): see EPIC-decisions.md.

## Merge plan

Base: `main` for every task.

| Order | Task | Shared surfaces | Notes |
| --- | --- | --- | --- |
| 1 | 351 one agent at several named steps | core (generated-agents.ts, plan and spec files), renderer, render-orchestrator, hooks.json, orchestrator template, reviewer-cold migration, libs, mirrors, plugin.json | Hold lifted by the user 2026-12-24. Blockers 348, 350, 364 and 395 merged. Only open task, so no overlap in this epic. guard-design skill lines are the user's edit. |

Version: whoever merges bumps plugin.json (patch) and rebuilds the libs. 384 is parked (p086 folded into it).
