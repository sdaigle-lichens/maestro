# 346 — commit request (round 2)

## Changed
- `.claude/agent-forks.json`
- `.claude/maestro.json`
- `.claude/scripts/lib/maestro-agent-sync.cjs`
- `.claude/scripts/lib/maestro-session.cjs`
- `.claude/scripts/maestro-channel-write-guard.cjs`
- `.claude/scripts/maestro-workflow-drift.cjs`
- `.claude/skills/guard-design/SKILL.md`
- `.claude/skills/maestro-architecture/SKILL.md`
- `.claude/skills/maestro/SKILL.md`
- `apps/maestro/.claude/skills/agent-fork-sync/SKILL.md`
- `apps/maestro/src/core/agent-sync.ts`
- `apps/maestro/src/core/channel-write-guard.ts`
- `apps/maestro/src/core/plugin-entries/maestro-session.ts`
- `apps/maestro/test/core/channel-write-guard.test.ts`
- `apps/maestro/test/core/workflow-drift-script.test.ts`
- `plugins/maestro/.claude-plugin/plugin.json`
- `plugins/maestro/scripts/lib/maestro-agent-sync.cjs`
- `plugins/maestro/scripts/lib/maestro-session.cjs`
- `plugins/maestro/scripts/maestro-channel-write-guard.js`
- `plugins/maestro/scripts/maestro-workflow-drift.cjs`
- `plugins/maestro/templates/maestro/SKILL.md`
- `scribe-output/agent-fork-sync.ast.json`
- `scribe-output/guard-design.ast.json`
- `scribe-output/maestro-architecture.ast.json`
- `.claude/agents/reviewer-cold.md`
- `.claude/handoffs/backend/reviewer-cold.md`
- `.claude/handoffs/reviewer-cold/backend.md`
- `.claude/skills/guard-design/guarded-files.txt`
- `apps/maestro/src/core/fork-template.ts`
- `apps/maestro/test/core/cold-review-workflow-346.test.ts`
- `apps/maestro/test/core/guard-diff-check.test.ts`
- `scripts/guard-diff-check.mjs`

## Did
- @backend: fork reviewer-cold (with record), Backend workflow instance/node/edges, two hand-off templates, scripts/guard-diff-check.mjs + guarded-files.txt, fork-aware channel write guard (fork-template.ts) and drift script, orchestrator template sentence, libs regenerated, plugin patch bump; two list fixes after review.
- manager review: on-track (m012); template edit and label-only two-round cap accepted (user, via manager).
- @test: fork confinement, fail-closed, drift, workflow config and guard-diff-check tests (fixture commits inside test code, per q010).
- @reviewer: FAIL ×2 on guarded-files.txt coverage, PASS on round 3 (every guard-design bypass row covered).
- @scribe: guard-design, maestro-architecture, agent-fork-sync skills updated, extract + apply run.
- host: `pnpm refresh:runtime` run by the user (q011).

## Deviations from the ticket
- One sentence added to the plugin's orchestrator template (on-track may take a condition edge out of the manager review); accepted by the user via the manager.
- Two-round cap enforced only by edge labels; accepted.
- maestro-task-status.cjs is on the guarded list (row 7 helper), so unrelated edits to it take the cold review; follow-up idea: move advanceHelperFor to its own file.
- Plugin version is 0.16.118 on the branch; task 344 lands 0.16.118 first, so the next patch above main is applied in the merge turn (project rule: every change under plugins/<name>/ bumps plugin.json, patch).

## Verified
On the working tree at base 45e74ebf773694b0bd565b4b38937022cc577d05 (uncommitted, to become the commit below): `just typecheck` passed; `pnpm --filter maestro exec vitest run` parity, channel-write-guard, workflow-drift-script, cold-review-workflow-346, guard-diff-check, config-validate, drift-builder-routes-239: 7 files, 144 tests passed (after the host's refresh:runtime). Full verification left to the landing.

## Proposed commit message
```
feat(maestro): cold review of guard, approval and hook changes in the Backend workflow (task 346)

Add reviewer-cold, a renamed fork of reviewer with a provenance record, as a
Backend workflow step after the manager review, taken when
scripts/guard-diff-check.mjs finds the diff touching a file in
.claude/skills/guard-design/guarded-files.txt. A cold FAIL routes back to
backend and the fix straight back to the cold review (at most two rounds).

The channel write guard and maestro-workflow-drift.cjs now recognise a fork by
its template name from agent-forks.json (fork-template.ts), so a renamed fork of
reviewer is channel-only; a fork with no record is judged by its own name.
Plugin patch bump.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```
