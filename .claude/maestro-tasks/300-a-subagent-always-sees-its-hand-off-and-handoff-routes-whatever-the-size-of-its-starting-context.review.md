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
