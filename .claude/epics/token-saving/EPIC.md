# Epic: token-saving

## Goal

Cut the context the maestro plugin loads into Claude sessions (skills, agents, hooks, MCP, needless steps) without losing clarity or edge-case handling.

## Scope

In: skills, agents, hook output, report seeds, the epic MCP server, needless steps, and the follow-ups they raise. Out: project rules.

## Decisions

- Quality bar: every task reports each instruction it removes, with where it still lives or why it is safe to drop. No edge case is lost. A test pinning wording changes only when the rule it guards survives.
- 393 skill edit (user approved, 2026-12-22): 393 also edits workers-and-landing (SKILL.md, sub-concepts/container.md); 396 rebases on it.
- Spawn stop (user, 2026-12-22): start no new worker after 391, 392 and 393; 394, 395 and 396 wait until the user says otherwise, even with auto_spawn_workers on.
- Hold: dropped by the user (2026-12-21). Merge turns and merges follow the merge plan without waiting for the user's go; every approval rule still applies.
- Version: origin/main publishes 0.16.149 (pushed 2026-12-22 for the move to another machine); later merges are local until the user pushes. Each task bumps the plugin.json patch on its branch; a merge turn that brings in a sibling's equal or higher bump re-bumps above it.
- Shared files: generated libs and mirrors are resolved with `pnpm refresh:runtime` in the worker's worktree, never hand-merged.
- Post-mortem follow-ups (user, 2026-12-21): 386 (p080/p082 stale view; record shape: numbered files, q048), 387 (p076 no-follow host writes; stamp helper fixed and guarded), 388 (p078/p081 config.lock: diagnose, one-call host merge, 282 stop narrowed, draft-config-lock folded in), 389 (p074 test step rule; FAIL wording repo-only), 390 (381 base commits in one plain file). Plan-reviewed, F1–F11 closed.
- Settled decisions and merged rows (tasks 278 to 393): see EPIC-decisions.md.

## Merge plan

Base: `main` for every task.

| Order | Task | Shared surfaces | Notes |
| --- | --- | --- | --- |
| 4 | 394 herdr resume command (F) | epics.ts (launch), libs, mirrors, plugin.json | Starts from main (391 merged). Probe first (throwaway HOME); may end in a note with no code. |
| 5 | 395 cold-review route and malformed HANDOFF (C) | next-action.ts, plan.ts, handback-gate.ts, libs, mirrors, plugin.json | Guarded files: cold review. 391 merged. Must merge before 351 (351 blocked by it). |
| 6 | 396 workers-and-landing rules (D) | workers-and-landing SKILL.md, scribe-output JSON | 391 merged. Only task editing that skill; re-extracts. No version bump. |

Version: whoever merges bumps plugin.json (patch) and rebuilds the libs. 384 is parked (p086 folded into it).
