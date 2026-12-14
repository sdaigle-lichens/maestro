# Task 300: manager review, round 1 (direction brief)

## Goal
Keep every subagent's SubagentStart context under Claude Code's per-string cap so HANDOFF labels and required payload names always reach the agent; anything too large goes by a Readable path, never Claude Code's saved preview file.

## Deviations
- @backend wrote no tests (role rule): the size matrix, oversized defaults, resume-after-path, by-path lifecycle and interrupted-restore tests go to @test, which runs next.
- Part shape has three extra optional fields (label, keep, replacement) beyond the brief's {id, text, tier}.
- An oversized scribe gap report is also named by path (still kept, never retired at start).
- A cold start without an agent_id records no path_deliveries; a by-path file then ages out with the 14-day sweep.

## Decisions
- Limit (docs quoted word for word in the task notes, fetched 2026-12-14): 10,000 characters per hook output string, measured per string even with several hooks; JSON wrapping not addressed. Budget 8,500 (1,500 margin); MAESTRO_CONTEXT_BUDGET may only lower it.
- No split across hooks: no hook-registration or settings change, so no overlap with 290.
- Spill files under the main checkout's channels/<scope>/.context/<agent_id>/, removed by the final SessionEnd sweep and retireScope; kept on a resumable end so a resumed agent's pointer resolves.
- An oversized same-run hand-off stays in its lane, is recorded in session.json path_deliveries at start, and is retired at that agent's SubagentStop with via:"path".
- Small contexts byte-identical to today's.

## Touches
apps/maestro/src/core: context-budget.ts (new), handoff-channels.ts, resume-delivery.ts, handoff-payload.ts, types.ts, plugin-entries/maestro-session.ts; generated lib maestro-session.cjs; plugins/maestro/scripts: maestro-inject-agent-context.js, maestro-subagent-log.js; plugin.json 0.16.76 to 0.16.77; .claude/maestro.json runtimeVersion. Mirrors pending the user's refresh:runtime.

## Sibling impact
- 292 (containerized-workers) rewrites the worktree/Docker notes of the same hook: those notes are now tier "required" parts; 292 rebases after this and keeps the size test green.
- 275's SubagentStop path in maestro-subagent-log.js gains a path_deliveries retire beside retireResumeDeliveries.
- 222/234: shared plugin.json, libs, mirrors; whoever merges second rebases.

## Questions
- Is the 8,500 budget (1,500 margin) acceptable, given the docs leave the JSON wrapping open?

## Commit stop (proposed)

Manager review m006: on-track. Budget basis for the user: the docs cap each hook output string at 10,000 characters and leave open whether the JSON wrapping counts, so the budget is 8,500 (1,500 margin).

### Changed
24 files in worktree /home/superadmin/gits/maestro-task-300 (branch task-300): new apps/maestro/src/core/context-budget.ts; handoff-channels.ts, resume-delivery.ts, handoff-payload.ts, types.ts, plugin-entries/maestro-session.ts; generated lib maestro-session.cjs and its .claude/scripts mirror; maestro-inject-agent-context and maestro-subagent-log (plugin + mirrors); 4 new test files under apps/maestro/test/core (context-*-300*); maestro-architecture skill (SKILL.md + 4 sub-concepts, stamped 2.8) and scribe-output/maestro-architecture.ast.json; plugin.json 0.16.77; .claude/maestro.json runtimeVersion 0.16.77.

### Verified
On the uncommitted tree over base 7b72028a: tsc clean; 22 affected test files, 715 tests passed (reviewer's run), 214 new tests passed (test's run); parity 44/44 after refresh:runtime; libs byte-identical to a fresh build; lint and Prettier clean. Full verification left to the landing.

### Known limits (reviewer, non-blocking)
- A cold start with no agent_id: a by-path hand-off is not retired at run end, and spill files share one no-agent-id folder; untested.
- A resumed agent whose hand-off went by path may be logged via resume instead of path.
- "Small contexts unchanged" holds by construction, not by comparison with pre-change output.

### Proposed commit message
feat(maestro): keep every subagent's starting context under Claude Code's hook output cap (300)

SubagentStart now budgets its additionalContext to 8,500 characters (cap 10,000 per hook string, docs read 2026-12-14). HANDOFF labels and required payload names always stay inline; payload shapes, the report and other large parts move to channels/<scope>/.context/<agent_id>/, removed when the workflow run ends. A same-run hand-off too large to inline is named by path, recorded in path_deliveries and retired at that agent's SubagentStop (via path). Plugin 0.16.77.

## Merge stop (proposed)

Commit 40cd8818 on task-300 (rebased onto main 3682927c; conflicts only in the maestro-architecture SKILL.md stamp line, kept main's, and the regenerated AST; plugin now 0.16.78). `pnpm verify` recorded GREEN on it (`tested`); full verification green on it. Done report r023.

Merge plan (`merge-plan`, READY, branch 1 behind main, merges clean): one step, `maestro-task-status.cjs merge` for task 300, a --no-ff merge of task-300 into main that also commits the epic bookkeeping files listed by the plan, removes the worktree and branch, and skips re-verifying when the merged code is identical to 40cd8818. It is SANDBOX-BLOCKED here, so the user runs it with `!` after approving.
