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
- Landing cost against 418: measured by lone task 431 (manager `maestro-mgr-c82c53c2`), not here.
- No worker-prune until 431 is done or `maestro-mgr-c82c53c2` says so: the 424 and 427 worktrees and transcripts are kept for the user's metrics and 431 (their message, 2026-12-28).
- 430 (merged 2026-12-28): see EPIC-decisions.md; its live check on 432 is done (2026-12-29, figures there); 433 follows it up. The maestro-review-checklist gap from 432 is handled (68a5c193).
- 433: plan-reviewed 2026-12-29, findings F1 to F4 agreed, task file final (e3d6184e). F4 was the user's choice: the main session names known failures and open doubts in each dispatch prompt. The user chose (2026-12-29) to start it after 431 is done: do not spawn it before, whatever `ready` prints; `maestro-mgr-c82c53c2` is asked to say when.
- After 433 merges: keep the worktree, session log and handoff files (`.consumed/` included) of the first task run under its rule until session "Maestro worker context bloat" says its size check is done (target: average 1,000 characters or less, no decision-changing doubt missing). `maestro-mgr-c82c53c2` does the same if that task is theirs.
- Settled decisions and merged rows (tasks 278 to 396, 398, and 351): see EPIC-decisions.md.

## Merge plan

Base: `main` for every task.

| Order | Task | Shared surfaces | Notes |
| --- | --- | --- | --- |
| 1 | 433 (replies carry only new, relevant facts) | report defaults, writing style, agent files, orchestrator template and its rendered copy, own reports and forks, plugin.json, plugin libs, handoff-contract.md, report-seeds-reconcile-340 test | Patch bump. No overlap with 431 (changes no reply rule). |

Version: whoever merges bumps plugin.json (patch) and rebuilds the libs. 384 is parked (p086 folded into it).
