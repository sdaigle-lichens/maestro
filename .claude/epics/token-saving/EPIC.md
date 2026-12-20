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
- Hold (user, 2026-12-17): no merge turn and no merge for any task until the user has done a small review of it and says to go ahead. Commits on task branches continue. Cleared by the user: 278, 333, 334, 335, 336, 235, 340, 337, 332, 343 (2026-12-18, merged), 348 (2026-12-18, merge turn given).
- Version (manager, 2026-12-17): origin/main publishes 0.16.99 and nothing is pushed yet, so a task merging under a version a sibling already set on unpushed main (333 under 278's 0.16.109) needs no extra bump; the next push ships it. A task whose branch already holds a higher bump keeps it.
- 357 (user, 2026-12-18, from post-mortem p035 and 353's r090): a background agent's HANDOFF label is read without the notification's closing tag, and (folded in by the user) a forward edge never passes over an unfinished manager or human review stop. Plan-reviewed (F1–F3 applied: real-notification fixture note before start, blocked on 352 and 353). Held. 356 (recordedInstall, first vs last record) is a lone task outside this epic.
- End-boundary follow-ups (user, 2026-12-19): 364 (guard helpers: shared descriptor check for manager-menu and report-reconcile only, write-tool list and path-key map in a no-import module, bookkeeping lists get comments only, one node-to-agent lookup, plan.ts untouched; 351 now blocked by 364), 365 (merge request / merge approval refused while task files are uncommitted; commit stop not checked), 366 (361 follow-up: p049 note plus one test; pane out of scope), 367 (note: context cost of epic and worker files, plus a cheaper refresh hand-off that keeps it), 368 (worker-runtime pure groups into named modules plus a large-file note and proposed rule; blocked by 365). Plan-reviewed, F1–F16 closed. New guarded-files.txt lines and the proposed rule are the user's to add. Not started until the user has updated Maestro and the plugin and says go. Scout items dropped by the user: plan.ts markDone dedupe, handoff-channels walk.
- Second batch (user, 2026-12-19): 373 (each stop prints its instructions when first reached; project-copy command, recorded launch mode, per-run token estimate), 374 (Docker-only and host-only text per runtime; manager reads per worker's recorded runtime; blocked by 373), 375 (drop the runtime-without-next fallback after a code check; blocked by 373), 376 (post-mortem step 5 to a reference; blocked by 371), 377 (update-skill-tags hidden and sent as a slash command from the app button, manage-marketplace user-only; create-plugin and create-marketplace kept per 026, user chose option a; probe precondition), 378 (manager stops reloading its skill per event; user runs the transcript checks). Plan-reviewed, F1–F7 withdrawn. No project has a worktree left. Any new `!` line is listed for the user to grant by hand.
- Shared files: plugin.json version (the later merge re-bumps) and the generated libs and mirrors (the later merge rebases and reruns pnpm refresh:runtime, never hand-merges).

## Merge plan

Base branch for every task: `main` (origin/HEAD). Version: each task bumps the plugin.json patch on its own branch; a task whose merge turn brings in a sibling's bump re-bumps above it. Generated libs and mirrors: resolved with `pnpm refresh:runtime` in the worker's worktree, never hand-merged.

Merged rows (orders 1 to 32, tasks 278 to 372): see EPIC-decisions.md.

| Order | Task | Base | Shared surfaces with siblings | Notes |
| --- | --- | --- | --- | --- |
| 33 | 373 | main | orchestrator template + rendered copy (374, 375), maestro-task-status and next-action sources, libs/mirrors, template wording tests, plugin.json | merges first of 373-375 |
| 34 | 376 | main | post-mortem SKILL.md, manager references/post-mortem-review.md, plugin.json | parallel OK with 373, 377, 378; whoever merges later merges main in and re-bumps |
| 35 | 377 | main | update-skill-tags and manage-marketplace frontmatter, app session-handoff, claude-preview, agent-sdk, plugin.json | parallel OK; probe (or user app check) must pass before the change; whoever merges later re-bumps |
| 36 | 378 | main | epic channel MCP instructions, maestro-epic and maestro-task-status sources (if a trigger), libs/mirrors, manager SKILL.md opening (374), plugin.json | parallel OK; whoever merges later of 374 and 378 merges main in, re-applies its manager SKILL.md edits, re-bumps and has the host run refresh:runtime |
| 37 | 374 | main | orchestrator template + rendered copy (373), manager SKILL.md + references (378), land-the-task, epic reports/show output, libs/mirrors, plugin.json | after 373 |
| 38 | 375 | main | orchestrator template + rendered copy (373, 374), template tests, plugin.json | after 373; merges main in if 374 landed first |

| Order | Task | Base | Shared surfaces with siblings | Notes |
| --- | --- | --- | --- | --- |
| 33 | 373 | main | orchestrator template + rendered copy (STEPS), plugin-entries libs and mirrors, plugin.json | first of the second batch; 374 and 375 wait for its merge |
| 34 | 377 | main | plugin.json only (skill frontmatter, session-handoff/claude-preview/agent-sdk) | parallel OK with all; later merge merges main in and re-bumps |
| 35 | 376 | main | post-mortem-review reference (371 already merged), plugin.json | parallel OK |
| 36 | 378 | main | maestro-manager SKILL.md (opening), maestro-epic libs and mirrors, plugin.json | parallel OK; shares manager SKILL.md with 374: whichever merges second merges main in and re-applies its edits |
| 37 | 374 | main | orchestrator template + rendered copy, maestro-manager SKILL.md, land-the-task, libs and mirrors, plugin.json | blocked by 373; after 378 in merge order |
| 38 | 375 | main | orchestrator template + rendered copy, plugin.json | blocked by 373; same template as 374: whichever merges second merges main in and reruns refresh:runtime |
| 39 | 379 | main | none (one test file) | parallel OK with all; post-mortem p050 |
| 40 | 356 | main | protected-plugin.ts (recordedInstall), libs and mirrors, plugin.json | linked late (user, after 375 merged); parallel OK with 378 and 374: whoever merges later merges main in, re-bumps the patch and reruns refresh:runtime |
| 41 | 382 | main | scripts/refresh-runtime.mjs + test, verify-runs.test.ts; only on the user's plugin pick: hook-delivery.ts (guarded), libs/mirrors, plugin.json | started first; its strip answer feeds 380's options |
| 42 | 381 | main | maestro-manager SKILL.md + references (optional), size tests, .claude/rules, plugin.json | parallel OK; if 381 and 382 both change plugins/, whoever merges second merges main in, re-bumps and reruns refresh:runtime |
| 43 | 380 | main | none (one new note) | parallel OK with all; no plugin change |
