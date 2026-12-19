# Epic: token-saving

## Goal

Cut the context the maestro plugin loads into Claude sessions (skills, agents, hooks, MCP, needless steps) without losing clarity or edge-case handling

## Scope

In: skill descriptions and bodies (278, 332, 333, 334), agents (335), hook output (336), report seeds and their reconcile in /maestro-update (340), the epic MCP server (337), and removing or scripting needless steps (338, last).
Out: project rules. The plugin ships none of its own; the user dropped this item.

## Decisions

- Quality bar: every task reports each instruction it removes, with where that instruction still lives or why it is safe to drop. No edge case or branch is lost. A test that pins wording changes only when the rule it guards survives.
- Settled decisions (278 description re-sync, 278 reuse, 338 relay, 336 scope, 235 joins, 335/336 bump, repo forks, 341 split, reviewer team meeting, 343 deferred cuts, 348 follow-ups, 355, 352 release, 352/355/357 order, 358-360 follow-ups, 361, 350 start): see EPIC-decisions.md
- Hold (user, 2026-12-17): no merge turn and no merge for any task until the user has done a small review of it and says to go ahead. Commits on task branches continue. Cleared by the user: 278, 333, 334, 335, 336, 235, 340, 337, 332, 343 (2026-12-18, merged), 348 (2026-12-18, merge turn given).
- Version (manager, 2026-12-17): origin/main publishes 0.16.99 and nothing is pushed yet, so a task merging under a version a sibling already set on unpushed main (333 under 278's 0.16.109) needs no extra bump; the next push ships it. A task whose branch already holds a higher bump keeps it.
- 357 (user, 2026-12-18, from post-mortem p035 and 353's r090): a background agent's HANDOFF label is read without the notification's closing tag, and (folded in by the user) a forward edge never passes over an unfinished manager or human review stop. Plan-reviewed (F1–F3 applied: real-notification fixture note before start, blocked on 352 and 353). Held. 356 (recordedInstall, first vs last record) is a lone task outside this epic.
- End-boundary follow-ups (user, 2026-12-19): 364 (guard helpers: shared descriptor check for manager-menu and report-reconcile only, write-tool list and path-key map in a no-import module, bookkeeping lists get comments only, one node-to-agent lookup, plan.ts untouched; 351 now blocked by 364), 365 (merge request / merge approval refused while task files are uncommitted; commit stop not checked), 366 (361 follow-up: p049 note plus one test; pane out of scope), 367 (note: context cost of epic and worker files, plus a cheaper refresh hand-off that keeps it), 368 (worker-runtime pure groups into named modules plus a large-file note and proposed rule; blocked by 365). Plan-reviewed, F1–F16 closed. New guarded-files.txt lines and the proposed rule are the user's to add. Not started until the user has updated Maestro and the plugin and says go. Scout items dropped by the user: plan.ts markDone dedupe, handoff-channels walk.
- Shared files: plugin.json version (the later merge re-bumps) and the generated libs and mirrors (the later merge rebases and reruns pnpm refresh:runtime, never hand-merges).

## Merge plan

Base branch for every task: `main` (origin/HEAD). Version: each task bumps the plugin.json patch on its own branch; a task whose merge turn brings in a sibling's bump re-bumps above it. Generated libs and mirrors: resolved with `pnpm refresh:runtime` in the worker's worktree, never hand-merged.

Merged rows (orders 1 to 30, tasks 278 to 370): see EPIC-decisions.md.

| Order | Task | Base | Shared surfaces with siblings | Notes |
| --- | --- | --- | --- | --- |
| 31 | 371 | main | epics.ts (post-mortem), epic-boundary.ts, maestro-epic.ts entry, maestro-epic.cjs and mirror, libs/mirrors, post-mortem-review reference, plugin.json | parallel OK; merges after 365 and 368; whoever merges later merges main in, rebuilds libs, re-bumps and has the host run refresh:runtime |
| 32 | 372 | main | orchestrator template + rendered copy, land-the-task step 5, manager SKILL.md (merge section), plugin.json | parallel OK; merges after 370: merges main in its merge turn (never rebased), re-applies its manager SKILL.md edits on 370's rewording, re-bumps and has the host run refresh:runtime; skill change: commit approval to the user |
