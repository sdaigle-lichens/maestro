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
- 351 follow-up (manager, 2026-12-24, q075), no ticket: five comments still say `reviewer-cold`: `apps/maestro/src/core/fork-template.ts:3`, `apps/maestro/src/core/channel-write-guard.ts:26` and `:71`, `plugins/maestro/scripts/maestro-workflow-drift.cjs:26` and `:39`. The next task that changes one of these files corrects them; no behaviour depends on them. Also open from r315: `forkable-agents.ts` is used only by its test; the step guard's fallback when its lib fails to load is untested; `workflow-canvas.tsx` is 1,937 lines (advisory limit 1,500); the `installing-maestro` skill may need a row for `maestro-agent-step-guard.js` and the `maestro-generated-agents` lib (the user's edit).
- Context measurement (user, 2026-12-25), 403 to 405, plan-reviewed: measure on demand first. No session-end hook, no stored records and no change to `metrics.json` until the user has seen 405's output on a real manager and worker session and decides whether automatic recording is worth building. Further trims are chosen from that output.
- 403, 404 and 405 (merged 2026-12-26), their overlap with 407, and the finished hold of 2026-12-25: see EPIC-decisions.md. On a later plugin update, update both the user-scope and project-scope installs before rebuilding the image.
- Context follow-ups (user, 2026-12-26), plan-reviewed, F1 to F10 agreed: 409 written first and merged 2026-12-26 (see EPIC-decisions.md). Its follow-ups, no ticket: move the command parser out of `scripts/context-report.mjs`; the report prints a project script's lowercase subcommand (from before 409). The `maestro-manager` core split is 412 (user, 2026-12-26: write it after 410, core of at most 14,000 characters, not 16,000). Compaction keeps the first 5,000 tokens of a skill (official skills docs).
- Fewer approval turns (user, 2026-12-26), plan-reviewed, F1 to F12 agreed: 410 merged 2026-12-26 (see EPIC-decisions.md); the user's live check of it is still open. 411 evaluates script-computed approval requests later, as a safety fix.
- 411 outcome (2026-12-27, evaluation only): don't build. 0 of 15 commit stops had a sensitive path git shows that the typed request left out, and merges are host-checked; a hand-over check would reverse user decision 410 (record written even when skills, plugins or rules change). Note: .claude/maestro-tasks/notes/411-script-computed-approval-requests.md. Reopen if readable approval records show silent commit approvals.
- Not built (2026-12-26): automatic commit approval. At most 12 of this epic's 129 commit requests were followed by a clean commit, since most tasks touch sensitive paths. Reopen only if clean commit stops exceed one third in another project's epic, counted the same way.
- Deferred (user, 2026-12-26), no ticket: filing a subagent's question straight to the manager without the worker's main session.
- Settled decisions and merged rows (tasks 278 to 396, 398, and 351): see EPIC-decisions.md.

## Merge plan

Base: `main` for every task.

| Order | Task | Shared surfaces | Notes |
| --- | --- | --- | --- |
| 2 | 411 | a note, one line here | Free to start: 410 has merged. No code, no version bump. |
| 3 | 412 | maestro-manager skill and references, maestro-epic.cjs, maestro-task-status.cjs, plugin.json, libs, mirrors | Free to start: 410 has merged. Can run beside 411. Bumps the patch version (0.16.164 if nothing lands first). |

Version: whoever merges bumps plugin.json (patch) and rebuilds the libs. 384 is parked (p086 folded into it).
