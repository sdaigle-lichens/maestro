# Epic: token-saving

## Goal

Cut the context the maestro plugin loads into Claude sessions (skills, agents, hooks, MCP, needless steps) without losing clarity or edge-case handling.

## Scope

In: skills, agents, hook output, report seeds, the epic MCP server, needless steps, and the follow-ups they raise. Out: project rules.

## Decisions

- Quality bar: every task reports each instruction it removes, with where it still lives or why it is safe to drop. No edge case is lost. A test pinning wording changes only when the rule it guards survives.
- Hold: dropped by the user (2026-12-21). Merge turns and merges follow the merge plan without waiting for the user's go; every approval rule still applies.
- Version: nothing is pushed yet (origin/main publishes 0.16.99). Each task bumps the plugin.json patch on its branch; a merge turn that brings in a sibling's equal or higher bump re-bumps above it.
- Shared files: generated libs and mirrors are resolved with `pnpm refresh:runtime` in the worker's worktree, never hand-merged.
- Post-mortem follow-ups (user, 2026-12-21): 386 (p080/p082 stale view; record shape: numbered files, q048), 387 (p076 no-follow host writes; stamp helper fixed and guarded), 388 (p078/p081 config.lock: diagnose, one-call host merge, 282 stop narrowed, draft-config-lock folded in), 389 (p074 test step rule; FAIL wording repo-only), 390 (381 base commits in one plain file). Plan-reviewed, F1–F11 closed.
- Settled decisions and merged rows (tasks 278 to 385): see EPIC-decisions.md.

## Merge plan

Base: `main` for every task.

| Order | Task | Shared surfaces | Notes |
| --- | --- | --- | --- |
| 46 | 386 | epics.ts, manager-approval.ts, approval guard, merge-turn-gate.ts, shared-stamp.ts, maestro-epic.cjs (guarded); manager references; guard-design; libs, mirrors, plugin.json | |
| 47 | 387 | epics.ts, merge-turn-files.ts, shared-stamp.ts, worktree-footprint.ts + new module, tasks.ts; guard-design; libs, mirrors, plugin.json | Blocked by 386. guarded-files.txt lines are the user's |
| 48 | 388 | maestro-task-status.cjs (guarded), land-the-task, manager SKILL.md, guard-design, draft-config-lock.md; libs, mirrors, plugin.json | Blocked by 387. Live check needs /maestro-update |
| 49 | 389 | handoff-seeds.ts, test handoff, .claude/agents/test.md; libs, mirrors, plugin.json | Merge turn given (base cc973dad) |
| 50 | 390 | two size tests, base-commit file, size-caps rule, updating-maestro skill | After 389. No plugin change |
