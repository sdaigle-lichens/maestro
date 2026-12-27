# 401 commit request

Branch task-401 in /Users/samuel-d/Documents/gits/maestro-task-401, HEAD 9d825df8 (the base; nothing committed yet).

## Proposed commit message
fix(maestro): follow an off-plan workflow agent's route back into the plan (401)

A workflow agent with no planned step that hands back on one of its own edges is now settled and routed from the first unfinished plan step. The off-plan target is kept in plan.off_plan_target until that agent reports (WAIT while it runs). Its blocking issues show as ASK from the UserPromptSubmit hook too, and every run is settled once. Agents outside the recorded workflow, or with no type, are still not settled.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

## Files staged (by path, all of the task's own changes)
- apps/maestro/src/core: types.ts, plan.ts, next-action.ts, handback-judge.ts
- apps/maestro/test/core/next-action-401.test.ts (new, 23 tests)
- plugins/maestro/scripts: maestro-next-action.js, maestro-task-status.cjs, lib/maestro-session.cjs (generated); plugins/maestro/.claude-plugin/plugin.json (0.16.156, collides with 406 on main, settled in the merge turn as q002 says)
- .claude/skills/maestro-architecture: SKILL.md, sub-concepts/hooks.md, sub-concepts/session-state.md; scribe-output/maestro-architecture.ast.json
- From the host's refresh:runtime: .claude/scripts/lib/maestro-session.cjs, .claude/scripts/maestro-next-action.cjs, .claude/scripts/maestro-task-status.cjs; version stamps in .claude/maestro.json and .claude/agent-forks.json

Host-run files in this commit (they need the user's recorded answer at the merge): .claude/scripts/**, .claude/skills/**, .claude/maestro.json.

## Verified on the uncommitted tree (base 9d825df8)
- Steps: @backend, manager review (m003 on-track), cold review, @test, @reviewer and @scribe all handed back success. handoff-issues --final: no problems.
- Type check clean. The affected test files pass: next-action-401 (23), 348, 348-hooks, 395 and rerecord-plan-359, 79 tests in all. parity.test.ts 44/44 after the host refresh. Prettier and ESLint are clean.
- Full verification left to the landing (the tested run in the merge turn).
- Post-mortem items: p010 to p013.
