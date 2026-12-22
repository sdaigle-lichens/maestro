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
- Version: nothing is pushed yet (origin/main publishes 0.16.99). Each task bumps the plugin.json patch on its branch; a merge turn that brings in a sibling's equal or higher bump re-bumps above it.
- Shared files: generated libs and mirrors are resolved with `pnpm refresh:runtime` in the worker's worktree, never hand-merged.
- Post-mortem follow-ups (user, 2026-12-21): 386 (p080/p082 stale view; record shape: numbered files, q048), 387 (p076 no-follow host writes; stamp helper fixed and guarded), 388 (p078/p081 config.lock: diagnose, one-call host merge, 282 stop narrowed, draft-config-lock folded in), 389 (p074 test step rule; FAIL wording repo-only), 390 (381 base commits in one plain file). Plan-reviewed, F1–F11 closed.
- Settled decisions and merged rows (tasks 278 to 390): see EPIC-decisions.md.

## Merge plan

Base: `main` for every task.

| Order | Task | Shared surfaces | Notes |
| --- | --- | --- | --- |
| 1 | 391 stale container writes (A) | maestro-tasks.cjs + tasks.ts, epics.ts, shared-stamp.ts, libs, mirrors, plugin.json | Guarded files: cold review. Done report carries the stale-container rule text for 396 (r292). Done 2026-12-22 at 4b1b9fda; merge turn given 2026-12-22, base 31c87c62. Owed on the host after merge: the task-queue concept skill's code-graph stamp (task-files.md edited in a container without code-graph). |
| 2 | 392 no sandbox-allow / maestro-update advice in a container (B) | advice hook, protected-plugin.ts, libs, mirrors, plugin.json | Rebases on 391. |
| 3 | 393 code-graph path in containers (G) | worker-runtime.ts, libs, mirrors, plugin.json | Merged 2026-12-22 as a80b6110; plugin bumped to 0.16.148 (8771e5b0). 391 and 392 merge it in at their turns. |
| 4 | 394 herdr resume command (F) | epics.ts (launch), libs, mirrors, plugin.json | Rebases on 391. Probe first (throwaway HOME); may end in a note with no code. |
| 5 | 395 cold-review route and malformed HANDOFF (C) | next-action.ts, plan.ts, handback-gate.ts, libs, mirrors, plugin.json | Guarded files: cold review. Rebases on 391. Must merge before 351 (351 blocked by it). |
| 6 | 396 workers-and-landing rules (D) | workers-and-landing SKILL.md, scribe-output JSON | Blocked by 391. Only task editing that skill; re-extracts. No version bump. |

Version: whoever merges bumps plugin.json (patch) and rebuilds the libs. 384 is parked (p086 folded into it).
