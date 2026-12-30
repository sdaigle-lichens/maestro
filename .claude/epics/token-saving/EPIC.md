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
- 394 live check, main part passed 2026-12-27 (0.16.166): after a herdr restart the manager came back by itself with the channel flag, `herdr-resume.json` says ok, and the held pane shows `working`. Not checked: the `blocked` status, a second restart, and a restart with `manager_channels` off (steps and limits: `.claude/maestro-tasks/notes/394-herdr-restart-channel-flag.md`; needs `manager_channels: true`, an installed plugin of 0.16.153 or later, and a session started with the channel flag).
- Deferred (user, 2026-12-24), no ticket: (1) enforcing a worker question left as plain text in its pane (398's gap); reopen if a worker does it again now that 398 is in. (2) the fallback watch leaving `.git/config.lock` on Linux; reopen if the live 394 check shows the doorbell does not survive a herdr restart, or the lock blocks a step again. Draft ticket text: `.claude/maestro-tasks/notes/394-herdr-restart-channel-flag.md`.
- 351 follow-up (manager, 2026-12-24, q075), no ticket: five comments still say `reviewer-cold`: `apps/maestro/src/core/fork-template.ts:3`, `apps/maestro/src/core/channel-write-guard.ts:26` and `:71`, `plugins/maestro/scripts/maestro-workflow-drift.cjs:26` and `:39`. The next task that changes one of these files corrects them; no behaviour depends on them. Also open from r315: `forkable-agents.ts` is used only by its test; the step guard's fallback when its lib fails to load is untested; `workflow-canvas.tsx` is 1,937 lines (advisory limit 1,500); the `installing-maestro` skill may need a row for `maestro-agent-step-guard.js` and the `maestro-generated-agents` lib (the user's edit).
- Context measurement (user, 2026-12-25), 403 to 405, plan-reviewed: measure on demand first. No session-end hook, no stored records and no change to `metrics.json` until the user has seen 405's output on a real manager and worker session and decides whether automatic recording is worth building. Further trims are chosen from that output.
- 403, 404 and 405 (merged 2026-12-26), their overlap with 407, and the finished hold of 2026-12-25: see EPIC-decisions.md. On a later plugin update, update both the user-scope and project-scope installs before rebuilding the image.
- Context follow-ups (user, 2026-12-26), plan-reviewed, F1 to F10 agreed: 409 written first and merged 2026-12-26 (see EPIC-decisions.md). Its follow-ups, no ticket: move the command parser out of `scripts/context-report.mjs`; the report prints a project script's lowercase subcommand (from before 409). The `maestro-manager` core split is 412 (user, 2026-12-26: write it after 410, core of at most 14,000 characters, not 16,000). Compaction keeps the first 5,000 tokens of a skill (official skills docs).
- Fewer approval turns (410 and 411, both merged; 410's live check passed; 411 says don't build): see EPIC-decisions.md.
- Not built (2026-12-26): automatic commit approval. At most 12 of this epic's 129 commit requests were followed by a clean commit, since most tasks touch sensitive paths. Reopen only if clean commit stops exceed one third in another project's epic, counted the same way.
- Deferred (user, 2026-12-26), no ticket: filing a subagent's question straight to the manager without the worker's main session.
- 412 (merged 2026-12-27): see EPIC-decisions.md. Live check passed 2026-12-27 (0.16.166): after a `/compact` in a real manager session the whole core was still in context, first line to last, with no truncation notice and no reload.
- 413 (doorbell test skipped with the channel flag, merged 2026-12-27): see EPIC-decisions.md. The fallback wording in opening.md was corrected in dd6660a9 (0.16.166). Live check 2026-12-27: with the flag on, the first `watch_epic` after a relaunch sent no test event and asked for no timer, and 415's review request m059 woke the manager by itself: passed. `/reload-plugins` seems to leave the old doorbell server running: relaunch after a plugin update.
- 415 (writing rules by reader) and 416 (channel folders cleaned by hooks), merged 2026-12-27: see EPIC-decisions.md.
- Hold of 2026-12-27 (no ticket after 416): lifted by the user 2026-12-27. Auto-spawn applies again.
- 418 and 419 (merged 2026-12-27): see EPIC-decisions.md. 419's live host check passed 2026-12-28.
- 420 (merged 2026-12-28): see EPIC-decisions.md. Open: measure the next comparable landing against 418.
- 421 (merged 2026-12-28): see EPIC-decisions.md.
- 422 (merged 2026-12-28): see EPIC-decisions.md. Larger cuts wait for context reports on real worker, landing and manager sessions run after 419 and 420.
- Hold (user, 2026-12-28, after 422): lifted by the user 2026-12-28; 422's worker closed and finished, 425 starts.
- 425 (merged 2026-12-28): see EPIC-decisions.md; its live check of reply sizes passed.
- 428 (merged 2026-12-28): see EPIC-decisions.md. Its open check, done on 430: one done report only, yes; reply size and main session growth, no gain shown (figures under 430 there).
- Landing cost against 418: measured by 431, report `.claude/maestro-tasks/notes/431-landing-cost-report.md`; the user decided to build neither the landing command nor the Haiku helper for now.
- 424, 427 and 431 are done and cleaned up (2026-12-29); the earlier hold on worker-prune, for those tasks, is lifted.
- 430 (merged 2026-12-28): see EPIC-decisions.md; its live check on 432 is done (2026-12-29, figures there); 433 follows it up. The maestro-review-checklist gap from 432 is handled (68a5c193).
- 433 (merged 2026-12-29, 13d5912aeddb, 0.16.183): see EPIC-decisions.md.
- 441 hold (no worker-prune): lifted by the user 2026-12-30, per n009 from manager-sidebar. That manager cleaned up 441 and ran the prune, which covers the one skipped after 439 and 444. Image builds and prunes need no check with it any more.
- 439 (merged 2026-12-29, 4899641faba9, 0.16.186): live check passed on 444; see EPIC-decisions.md.
- 444 (merged 2026-12-29, aa8fe52b395e, docs only): see EPIC-decisions.md. Not ticketed: worker-delivery.ts HERDR_PANE_ID has no length cap, herdr-client.ts has 32. Manager's advice to the user (2026-12-29): leave it; the check already accepts only letters and digits in the right form and no real problem is known, so a full task is not worth its cost. It is a guarded file, so never a small fix: a ticket, only if the user asks. test-maestro's name: fixed at the user's request in a9ff3634 (skill, maestro.json, two docs).
- 433's reply-size check is done, on 438 (2026-12-29): target of 1,000 characters not met (average 1,351, 4 replies); figures in EPIC-decisions.md. No records are kept for it any more.
- 446 (merged 2026-12-30, a7bd88f1e517, 0.16.188): see EPIC-decisions.md. Live check open (user, after the plugin update): restart a manager from the app, its command has `--autocompact 140k` and it calls `watch_epic` unprompted; `/clear` a manager, the reminder appears. Also open: regenerate scribe-output/workers-and-landing.ast.json (`code-graph extract --all`); it lacks 446's edits to that skill.
- State (2026-12-30, after 446): no open task, no unacknowledged report. 446's worker, worktree and branch are removed. Local main is not pushed (the user pushes). Installed plugin 0.16.186: the user updates it to 0.16.188 for 446.
- Quiet main for 442: over, 442 merged 2026-12-29 (8dd9dcfd; manager-sidebar's EPIC.md, 8ecb5ded).
- 437 is on hold (user): never start it without asking, although the tracker shows it ready. Reason and what must change first: its task file and the "Outcome of 437" section of notes/384-trusted-host-refresh-shapes.md.
- User preference: keep context as low as possible. Prefer no new rule or skill line for a one-off problem; add it when the problem recurs (reason given on 422).
- Known, no ticket, not investigated: 9 stale entries in the maestro-architecture docs index; 1 stale graph vertex in the task-queue skill (r370). Post-mortem items stay unreviewed until the user asks.
- Worker cleanup order (p174, 439): `close-worker <slug> <worker>` alone in its call, positional arguments; go on only after it prints `Closed`. Reason: chained with finish-worker, a failed close still recorded 439's worker finished, and the user had to close the tab by hand. The pinned finish-worker removes the worktree and branch but left 444's worker listed as active; the plain finish-worker then recorded it finished. Run both and check `show`.
- Measure a Docker worker's agents before finish-worker, which removes the kept conversation: read `agent-*.jsonl` under ~/.cache/maestro/workers/maestro-94acb429/<worker>/ (last assistant text for the reply size, tool_use inputs for the commands run).
- Settled decisions and merged rows (tasks 278 to 396, 398, and 351): see EPIC-decisions.md.

## Merge plan

Base: `main` for every task.

| Order | Task | Shared surfaces | Notes |
| --- | --- | --- | --- |

Version: whoever merges bumps plugin.json (patch) and rebuilds the libs. 384 is parked (p086 folded into it).
