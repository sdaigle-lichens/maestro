# Manager review — 373 (round 1)

## Goal
Move the stop bodies out of the always-loaded orchestrator Step 3 so each prints when first reached, via a project-copy command; hooks/approval output only repeat the command.

## Deviations
- Measured saving for the ticket's "typical run" (manager review, 1 human review, commit + merge approval checks, both modes on) is small: ~11.5k → ~11.0k tokens, because that run reaches almost every stop. Per-turn context before a stop is reached is ~3.4k tokens lighter; runs without an epic save more. A run with handoff issues adds ~0.8k and cancels the saving.
- `maestro-task-status.cjs` (~4,800 lines) not split: only a small dispatcher added; logic lives in the new TS module.
- .claude/scripts mirrors not refreshed (containerized worker): `pnpm refresh:runtime` left to the landing on the host; parity test fails until then.

## Decisions
- One command: `node .claude/scripts/maestro-task-status.cjs stop <manager-review|human-review|approval|handoff-issues|blocked|question> [--full]`, pure `renderStop(name, ctx, shown)` in core.
- Mode chosen from the worker's recorded launch settings, never current maestro.json; unrecorded mode prints every variant, labelled.
- Full body once per run (flag `stops_shown` in the session plan), then a one-line reminder naming `--full`; no plan → always full.
- Template keeps every trigger, first command (incl. host `excluded approval-check` "alone in its call"), and hard rules (never bypassed, never approve a red suite, a manager line is never the user's approval).
- Rejected: STOPS.md with conditional markers; hook-injected bodies (version gap could drop a rule).

## Touches
plugins/maestro/templates/maestro/SKILL.md + rendered .claude/skills/maestro/SKILL.md (45,534 → 32,005 B / 46,166 → 32,637 B); new core stop-instructions.ts + plugin-entries/maestro-stop-instructions.ts (new lib + install asset); next-action.ts, plan.ts, types.ts, maestro-epic.ts (approval output appends the command); maestro-task-status.cjs dispatcher; maestro-install.js / install.ts asset list; wording-pin tests moved to stop output via test/helpers/stop-text.ts; plugin.json 0.16.134 → 0.16.135.

## Sibling impact
Edits the same template/STEPS region and maestro-task-status.cjs / maestro-epic.ts as the batch's post-mortem, app-skill and manager-reload tasks and 371: second to merge re-bumps and reruns refresh:runtime (per ticket).

## Questions
- Is the small typical-run saving acceptable, given the main gain is per-turn context before stops are reached?

## Verified
Uncommitted working tree on task-373 (base 651b0bf1). Run by @backend: typecheck, lint, Prettier check pass; 167 affected test files (4,206 tests) pass; parity test fails only on stale .claude/scripts mirrors (needs refresh:runtime at landing). New renderStop/CLI tests still to be written by @test. Full verification left to the landing.
