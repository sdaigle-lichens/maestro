# Epic: token-saving

## Goal

Cut the context the maestro plugin loads into Claude sessions (skills, agents, hooks, MCP, needless steps) without losing clarity or edge-case handling

## Scope

In: skill descriptions and bodies (278, 332, 333, 334), agents (335), hook output (336), report seeds and their reconcile in /maestro-update (340), the epic MCP server (337), and removing or scripting needless steps (338, last).
Out: project rules. The plugin ships none of its own; the user dropped this item.

## Decisions

- 356 worktree rule (user, 2026-12-19): follow Claude Code's docs. The main checkout's project-scope maestro record applies to that repository's verified worktrees; a record scoped to any other project never applies. This repo's refresh:runtime hook strip (353) may become unneeded for worktrees; not changed in 356.
- Quality bar: every task reports each instruction it removes, with where that instruction still lives or why it is safe to drop. No edge case or branch is lost. A test that pins wording changes only when the rule it guards survives.
- Settled decisions (278 description re-sync, 278 reuse, 338 relay, 336 scope, 235 joins, 335/336 bump, repo forks, 341 split, reviewer team meeting, 343 deferred cuts, 348 follow-ups, 355, 352 release, 352/355/357 order, 358-360 follow-ups, 361, 350 start): see EPIC-decisions.md
- Hold (user, 2026-12-17): no merge turn and no merge for any task until the user has done a small review of it and says to go ahead. Commits on task branches continue. Cleared by the user: 278, 333, 334, 335, 336, 235, 340, 337, 332, 343 (2026-12-18, merged), 348 (2026-12-18, merge turn given), 383 (2026-12-21, merged as 7c948e3a), 385 (2026-12-21, merged as 7af5494d), 381 and 380 (2026-12-21, merged as b36af2da and 64157d1b; next: review follow-ups and post-mortem).
- Version (manager, 2026-12-17): origin/main publishes 0.16.99 and nothing is pushed yet, so a task merging under a version a sibling already set on unpushed main (333 under 278's 0.16.109) needs no extra bump; the next push ships it. A task whose branch already holds a higher bump keeps it.
- 357 (user, 2026-12-18, from post-mortem p035 and 353's r090): a background agent's HANDOFF label is read without the notification's closing tag, and (folded in by the user) a forward edge never passes over an unfinished manager or human review stop. Plan-reviewed (F1–F3 applied: real-notification fixture note before start, blocked on 352 and 353). Held. 356 (recordedInstall, first vs last record) is a lone task outside this epic.
- End-boundary follow-ups (user, 2026-12-19): 364 (guard helpers: shared descriptor check for manager-menu and report-reconcile only, write-tool list and path-key map in a no-import module, bookkeeping lists get comments only, one node-to-agent lookup, plan.ts untouched; 351 now blocked by 364), 365 (merge request / merge approval refused while task files are uncommitted; commit stop not checked), 366 (361 follow-up: p049 note plus one test; pane out of scope), 367 (note: context cost of epic and worker files, plus a cheaper refresh hand-off that keeps it), 368 (worker-runtime pure groups into named modules plus a large-file note and proposed rule; blocked by 365). Plan-reviewed, F1–F16 closed. New guarded-files.txt lines and the proposed rule are the user's to add. Not started until the user has updated Maestro and the plugin and says go. Scout items dropped by the user: plan.ts markDone dedupe, handoff-channels walk.
- Second batch (user, 2026-12-19): 373 (each stop prints its instructions when first reached; project-copy command, recorded launch mode, per-run token estimate), 374 (Docker-only and host-only text per runtime; manager reads per worker's recorded runtime; blocked by 373), 375 (drop the runtime-without-next fallback after a code check; blocked by 373), 376 (post-mortem step 5 to a reference; blocked by 371), 377 (update-skill-tags hidden and sent as a slash command from the app button, manage-marketplace user-only; create-plugin and create-marketplace kept per 026, user chose option a; probe precondition), 378 (manager stops reloading its skill per event; user runs the transcript checks). Plan-reviewed, F1–F7 withdrawn. No project has a worktree left. Any new `!` line is listed for the user to grant by hand.
- 380 pick (user, 2026-12-20, q044): option 2. A main-checkout host script regenerates a Docker worker's mirrors from its worktree's sources without running worktree code, under a narrow exclusion the user grants once. Plan review (2026-12-20) found the shape (where esbuild runs) is the real decision; the user parked it as optional exploration task 384, outside this epic, started only if the user wants to drop the manual step. Options 1, 3 and 4 not built.
- 385 shape (user, 2026-12-21, q047): option A amended by plan review F1-F6 (turn files and per-task test-result files beside .verdicts/; stale view reads the turn only from files; host numbers turn files; host reads .tested only for Docker workers; folders made before launch). B, C and the in-place option D not chosen. Live check (381's merge turn, 2026-12-21): passed for the merge turn and tested with no restart, so the restart wording can go (a follow-up); the approval-request after a merge-turn write still refused (p080), and a rewritten approval record was stale in 380's container (p082).
- Post-mortem follow-ups (user, 2026-12-21): 386 (p080/p082 stale view, restart wording narrowed), 387 (p076 no-follow host writes, stamp helper fixed and guarded), 388 (p078/p081 config.lock: diagnose, one-call host merge, 282 stop narrowed, draft-config-lock folded in), 389 (p074 test step rule; FAIL wording repo-only), 390 (381 base commits in one plain file). Plan-reviewed, F1–F11 closed. Hold: no merge turn until the user says go.
- Shared files: plugin.json version (the later merge re-bumps) and the generated libs and mirrors (the later merge rebases and reruns pnpm refresh:runtime, never hand-merges).

## Merge plan

Base branch for every task: `main` (origin/HEAD). Version: each task bumps the plugin.json patch on its own branch; a task whose merge turn brings in a sibling's bump re-bumps above it. Generated libs and mirrors: resolved with `pnpm refresh:runtime` in the worker's worktree, never hand-merged.

Merged rows (orders 1 to 45, tasks 278 to 385): see EPIC-decisions.md.

| Order | Task | Base | Shared surfaces | Notes |
| --- | --- | --- | --- | --- |
| 46 | 386 | main | epics.ts, manager-approval.ts, approval guard, merge-turn-gate.ts, maestro-epic.cjs (all guarded); manager references (size caps); guard-design; libs, mirrors, plugin.json | p080 + p082 + restart wording. Record shape goes to the user before building |
| 47 | 387 | main | epics.ts, merge-turn-files.ts, shared-stamp.ts (becomes guarded), worktree-footprint.ts + new shared module, tasks.ts; guard-design; libs, mirrors, plugin.json | p076. Blocked by 386. guarded-files.txt lines are the user's |
| 48 | 388 | main | maestro-task-status.cjs (guarded), land-the-task, manager SKILL.md (size caps), guard-design, draft-config-lock.md; libs, mirrors, plugin.json | p078/p081. Blocked by 387. Diagnosis first; live check needs /maestro-update |
| 49 | 389 | main | handoff-seeds.ts, rendered test handoff, .claude/agents/test.md; plugin.json | p074. Parallel OK; later merge re-bumps |
| 50 | 390 | main | two size tests, new base-commit file, size-caps rule | 381 follow-up. Parallel OK; no plugin change |
