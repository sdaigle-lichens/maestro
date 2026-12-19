# Epic: token-saving

## Goal

Cut the context the maestro plugin loads into Claude sessions (skills, agents, hooks, MCP, needless steps) without losing clarity or edge-case handling

## Scope

In: skill descriptions and bodies (278, 332, 333, 334), agents (335), hook output (336), report seeds and their reconcile in /maestro-update (340), the epic MCP server (337), and removing or scripting needless steps (338, last).
Out: project rules. The plugin ships none of its own; the user dropped this item.

## Decisions

- Quality bar: every task reports each instruction it removes, with where that instruction still lives or why it is safe to drop. No edge case or branch is lost. A test that pins wording changes only when the rule it guards survives.
- The orchestrator's description re-syncs into existing projects when the project hasn't edited it (user's choice at plan review, F1). 278 owns that description alone.
- 278 was reused and narrowed in place. Its original MCP and agent criteria moved to 337 and 335.
- 338 leads with the worker-to-manager relay: hops a hook or script could carry so neither session spends a turn on transport (user's request, added after the tasks were written).
- Hold (user, 2026-12-17): no merge turn and no merge for any task until the user has done a small review of it and says to go ahead. Commits on task branches continue. Cleared by the user: 278, 333, 334, 335, 336, 235, 340, 337, 332, 343 (2026-12-18, merged), 348 (2026-12-18, merge turn given).
- Version (manager, 2026-12-17): origin/main publishes 0.16.99 and nothing is pushed yet, so a task merging under a version a sibling already set on unpushed main (333 under 278's 0.16.109) needs no extra bump; the next push ships it. A task whose branch already holds a higher bump keeps it.
- 336 scope (user, 2026-12-17): 336 leaves the report seeds and the approval/secret/review/question/hand-back gate denials uncut. The security denials are never cut (risky for little saving). Report seeds moved to 340 (user, 2026-12-17): shorter seeds, plus a /maestro-update offer, approved by the user, to bring old or customised report copies up to the newest default, so the known-earlier-bodies list stays at two per agent.
- 235 joins (user, 2026-12-17): the lone-task manager (235) is linked to this epic so 332 and 337, which it blocks, can run here. It is not a token-saving change itself. Manager, m006: task-scope approval folders keep the colon (task:NNN), a named known limit on Windows; 235's guard and mount changes only extend the .claude/epics protections to .claude/managed-tasks. 235 and 340 both edit maestro-install.js: 235 merges first, 340 merges main in its merge turn.
- 335 and 336 both set 0.16.110 on their branches: whichever merges second re-bumps above the first in its merge turn.
- Repo forks (user, 2026-12-17): this repo's own .claude/agents/scribe.md and .claude/agents/test.md are not brought in line with 335's plugin agents; no ticket for it.
- 341 split (user, 2026-12-18): 342 closes 338's known gaps and the review findings S3–S5, M1–M4; 343 evaluates real runs and the deferred cuts after manager-sidebar 267–270. After 338 lands, the user wants a team meeting on the reviewer subagent's performance (the plan-reviewer found B1, S1, S2 that @reviewer missed) and on improvements in general.
- Team meeting on the reviewer (user, 2026-12-18): rows backend-1..4, refactor-2, reviewer-1, reviewer-2 applied (eb7eaef8). reviewer-5 (a cold review before @test) became 345 (size placing one agent in several steps; the user wants the best case kept) and 346 (the cold review step, after the manager review, script-decided for guard/approval/hook diffs, straight back to the cold review after its own FAIL, at most two rounds). reviewer-4 (plugin reviewer agent edit) stays blocked.
- 343 deferred cuts (user, 2026-12-18, q012): build only O5 narrowed to p019 (plan refuses a mark-task-done step); 1b, O4, #6 and O2 are not built.
- 348 follow-ups (user, 2026-12-18): 352 (guard list), 353 (refresh:runtime settings hooks), 354 (turn measurement on 350's run), plan-reviewed with no open finding. 350 is held: not started until the user says so, after updating the installed maestro plugin to 0.16.121 (it was 0.16.119); record the version seen when 350 starts. Landing step for 350: before its merge, copy its whole session folder (log.jsonl and session.json) into .claude/maestro-tasks/notes/ for 354. 352 and 353 are held too (user, 2026-12-18): committed in c01309b3, nothing starts until the user says so. 353 released (user, 2026-12-18): started alone; the user reports the installed plugin is updated (0.16.121 in the repo). 350 and 352 stay held. 353 fix (user, 2026-12-18, q016): option (a), refresh:runtime strips the Maestro hook entries from .claude/settings.json after its install step; a hook new on a branch does not run here until the installed plugin is updated.
- 355 (user, 2026-12-18, from post-mortem p034): ready checks the Docker worker image through a read-only launcher check against a build record (F1: option a, the check runs `claude --version`; no docker call, stays sandboxed), and a refused launch writes a new `launch-failed` inbox entry carrying the full recovery. Plan-reviewed, F1–F5 closed. Held: not started until the user says so.
- 357 (user, 2026-12-18, from post-mortem p035 and 353's r090): a background agent's HANDOFF label is read without the notification's closing tag, and (folded in by the user) a forward edge never passes over an unfinished manager or human review stop. Plan-reviewed (F1–F3 applied: real-notification fixture note before start, blocked on 352 and 353). Held. 356 (recordedInstall, first vs last record) is a lone task outside this epic.
- Next after 353 (user, 2026-12-18): 352 is released to start once 353 has merged; 350 and 355 stay held.
- After 352 merged (user, 2026-12-18): 357 and 355 started in parallel (no shared source; only plugin.json and libs/mirrors). 355 merges first, then 357 merges main in its turn, re-bumps and reruns refresh:runtime. 350 stays held; whoever merges after it does the same.
- Post-mortem follow-ups (user, 2026-12-18): 358 (confined reviewer reads injected skills by SKILL.md path; user chose option b, Skill stays refused), 359 (re-recording a plan keeps finished steps; p009/p019 already fixed by 343), 360 (note only: why channel payloads go missing or are overwritten; the user picks the fix). Plan-reviewed, F1–F7 closed; F1: the user chose to block 358 and 359 on 350. Not started until the user says so. The refresh:runtime hand-off for Docker workers stays (decided 2026-12-06 in manager-worker-messaging: the container keeps .claude/scripts read-only). Other unreviewed post-mortem items stay notes.
- 360 follow-up (user, 2026-12-18): 361 builds the user's pick, per-round channel file names `<sender>.<round>.md` (p031; p018 only if a test shows it). Plan-reviewed, F1–F5 closed: the resumed sender gets its file in a `write:` line; readers match sender + `.N.md` + written-since; the scribe lane stays on `.1.md`; F4 (user's pick A): newest round inline, older rounds by path only. Blocked by 350 and 359. Not started until the user says so.
- 350 started (user, 2026-12-18): installed maestro plugin 0.16.121 (newest in the plugin cache; repo source plugin.json 0.16.123), so 354's precondition (>= 0.16.121) holds. Before 350's merge the manager copies its session folder (log.jsonl, session.json) into .claude/maestro-tasks/notes/ for 354.
- End-boundary follow-ups (user, 2026-12-19): 364 (guard helpers: shared descriptor check for manager-menu and report-reconcile only, write-tool list and path-key map in a no-import module, bookkeeping lists get comments only, one node-to-agent lookup, plan.ts untouched; 351 now blocked by 364), 365 (merge request / merge approval refused while task files are uncommitted; commit stop not checked), 366 (361 follow-up: p049 note plus one test; pane out of scope), 367 (note: context cost of epic and worker files, plus a cheaper refresh hand-off that keeps it), 368 (worker-runtime pure groups into named modules plus a large-file note and proposed rule; blocked by 365). Plan-reviewed, F1–F16 closed. New guarded-files.txt lines and the proposed rule are the user's to add. Not started until the user has updated Maestro and the plugin and says go. Scout items dropped by the user: plan.ts markDone dedupe, handoff-channels walk.
- Shared files: plugin.json version (the later merge re-bumps) and the generated libs and mirrors (the later merge rebases and reruns pnpm refresh:runtime, never hand-merges).

## Merge plan

Base branch for every task: `main` (origin/HEAD). Version: each task bumps the plugin.json patch on its own branch; a task whose merge turn brings in a sibling's bump re-bumps above it. Generated libs and mirrors: resolved with `pnpm refresh:runtime` in the worker's worktree, never hand-merged.

| Order | Task | Base | Shared surfaces with siblings | Notes |
| --- | --- | --- | --- | --- |
| 1 | 278 | main | skill frontmatter (333, 334), plan-review contract (335), libs/mirrors (333, 336, 338), plugin.json | merges first |
| 2 | 333 | main | orchestrator template + land skills (278 frontmatter), landing tests (332), libs/mirrors, plugin.json | after 278 |
| 3 | 334 | main | maestro-update frontmatter (278), plugin.json | after 278 |
| 4 | 335 | main | plan-reviewer contract (278), plugin.json | after 278, re-checks the contract |
| 5 | 336 | main | libs/mirrors (278, 333, 338), plugin.json | any time after 278 and 333 |
| 5b | 235 | main | maestro-epic entry and epics.ts (337), manager skill (332), libs/mirrors (336, 340), plugin.json | merges after 336; rebases and re-bumps; 332 and 337 wait for it |
| 6 | 340 | main | report-defaults and seed sync (336), maestro-update skill (334), libs/mirrors, plugin.json | blocked by 336 |
| 7 | 332 | main | manager skill, landing tests (333), plugin.json | blocked by 235 and 330; after 333 |
| 8 | 337 | main | epic channel script, plugin.json | blocked by 235 |
| 9 | 338 | main | everything above | last; blocked by all others, including 340 |
| 10 | 342 | main | 338's relay code (question gate, worker-delivery, landing-guards, maestro-epic), manager skill, guard-design and plugin-libs-parity skills, libs/mirrors, plugin.json | blocked by 338; split from 341 by the user (2026-12-18); bumps patch above main at its merge turn |
| 11 | 343 | main | notes/, plugin-entries, human-review gate and isolation test (1b), epic channel (#6), libs/mirrors, manager and landing skills, plugin.json | blocked by 342 and manager-sidebar 267–270; the epic's end step waits for it (341 closed, split into 342 and 343) |
| 10a | 345 | main | notes/ and task 346's file only | sizing, no code; parallel OK with 342; marked done only after the user's choice is recorded and 346 amended |
| 12 | 346 | main | .claude/maestro.json, .claude/handoffs, guard-design file list, rendered orchestrator, possibly runtime libs/mirrors and plugin.json | blocked by 345 and 342; merges after 342 (and after 343 if both touch libs); rebases and re-bumps |
| 13 | 349 | main | notes/ only (new sizing note) | sizing, no code; parallel OK with 348; started alone at the user's request (2026-12-18) |
| 14 | 348 | main | plugin scripts (set-session-workflow, task-status, subagent-log, new hook), hooks.json and install manifest, apps/maestro/src/core gates and success-path, orchestrator STEPS, libs/mirrors, plugin.json | started with 343 (user, 2026-12-18); bumps patch above main at its merge turn; if 343 also touches libs, whichever merges second merges main in its merge turn and reruns refresh:runtime |
| 15 | 350 | main | agent forking (fork roles, handoff templates, report fallback, fork records), orchestrator rendering, libs/mirrors, plugin.json | blocked by 348 and 349 (349 merged); merges after 348; 351 (no epic) waits for it; held by the user until the plugin is 0.16.121 |
| 16 | 352 | main | .claude/skills/guard-design/guarded-files.txt, guard-diff-check test | parallel OK with 350 and 353; no version bump |
| 17 | 353 | main | scripts/refresh-runtime.mjs and its test, a doc line | parallel OK with 350 and 352; project-side only, no version bump (stops and asks if a plugin file is needed) |
| 18 | 354 | main | notes/ only | blocked by 350; needs 350's copied session folder |
| 19 | 355 | main | epics.ts inbox and ready, worker-runtime, launcher script, epic channel script, manager skill (must not grow), libs/mirrors, plugin.json | parallel OK with 352 and 353; merges after 350, merges main in its merge turn, re-bumps and reruns refresh:runtime; held by the user |
| 20 | 357 | main | next-action.ts, plan.ts, handoff-label.ts (maybe), libs/mirrors, plugin.json | blocked on 352 and 353; merges after 350 and 355, merges main in its merge turn, re-bumps and reruns refresh:runtime; held by the user |
| 21 | 358 | main | repl-code.ts, channel-write-guard.ts (350), inject hook, libs/mirrors, plugin.json | blocked by 350; merges before 359 |
| 22 | 359 | main | plan.ts, maestro-task-status (350), orchestrator template (one sentence at most), libs/mirrors, plugin.json | blocked by 350; merges after 358, rebases, re-bumps and reruns refresh:runtime |
| 23 | 360 | main | notes/ only | note only, no code; parallel OK with every task |
| 24 | 361 | main | handoff-channels.ts, handoff-payload.ts, resume-delivery.ts (350), inject/resume-target/subagent-log hooks (350), interactions pane, channels sub-concept, libs/mirrors, plugin.json | blocked by 350 and 359; merges after 358 and 359, merges main, re-bumps and reruns refresh:runtime; skill change: commit approval to the user |
| 25 | 364 | main | manager-menu, report-reconcile, write-tool guards, handoff-routes, handback-judge, success-path, landing-guards (comments), libs/mirrors, plugin.json | parallel OK with 365, 366, 367; merges before 351; second merge re-bumps and reruns refresh:runtime |
| 26 | 365 | main | landing-guards, epics.ts (approval-request), libs/mirrors, plugin.json | parallel OK with 364 and 366; merges before 368 |
| 27 | 366 | main | tests, notes/; handoff-channels, libs/mirrors, plugin.json only if a fix | parallel OK with every task |
| 28 | 367 | main | notes/ only | note only, no version bump; parallel OK with every task |
| 29b | 369 | main | maestro-sandbox-allow.cjs and mirror, maestro-update skill (user approves the commit), plugin.json | parallel OK with 364-368; added by the user 2026-12-19 without plan review (ready's image check cannot run `claude --version` in the sandbox) |
| 29 | 368 | main | worker-runtime and its importers (epics.ts), new pure modules, notes/, libs/mirrors, plugin.json | blocked by 365; parallel OK with 364 and 366; second merge re-bumps and reruns refresh:runtime |
