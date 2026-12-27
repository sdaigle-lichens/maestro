# Manager review — task 415, round 1 (direction only)

## Goal
One shared agent-style text (writing-style.ts, 570 chars) injected on a workflow subagent's first run and placed at the top of the orchestrator STEPS with a user-style line; manager core gets user style + agent style with never-shorten list; one rule line per written artifact (item 4 of the ticket).

## Deviations
- No tests written yet: left to the @test step (hints at .claude/channels/task-415/test/backend.1.md).
- Three .claude/scripts mirrors are stale: the container cannot write there; parity fails on them only. Host fix: `! pnpm refresh:runtime` (to run at landing).
- Final-message median not readable in the container; host command given in notes/415-baseline.md.

## Decisions
- Shared text lives in new module apps/maestro/src/core/writing-style.ts (AGENT_STYLE, USER_STYLE), exported via the maestro-session bundle.
- Hook adds it as a required block (never moved out to a file for size); not on resume, team-meeting, owner run, plan-reviewer.
- Handoff-file rule and its denied-write exception are one sentence in payloadRequirement (handoff-payload.ts), so a resumed agent gets both.
- Manager core: new "Writing" bullet under "At every turn"; core shrank 13,758 → 13,740 chars; shortened passages listed in notes/415-baseline.md.
- Plugin 0.16.166 → 0.16.167 (patch).

## Touches
writing-style.ts (new), handoff-payload.ts, runtime-instructions.ts, stop-instructions.ts, plugin-entries/maestro-session.ts, libs maestro-session.cjs + maestro-stop-instructions.cjs, maestro-inject-agent-context.js, templates/maestro/SKILL.md + rendered .claude/skills/maestro/SKILL.md, maestro-manager SKILL.md and references (reports, containerized-worker, other-epics, post-mortem-review), land-the-task SKILL.md + containerized-worker.md, maestro-post-mortem SKILL.md, plugin.json.

## Sibling impact
Touches text that other token-saving tasks also edit (manager core, stop-instructions, orchestrator STEPS): a later rebase may conflict in prose; libs are regenerated, not hand-merged. Adds ~794 chars per first subagent run, ~1.2 KB to the orchestrator.

## Questions
None. Baseline and figures: .claude/maestro-tasks/notes/415-baseline.md.
