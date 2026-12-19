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

## Commit stop (after manager review m032 on-track)

Corrections since the brief: reviewer round 1 FAIL (stops_shown not reset for a new --task on the same workflow) fixed by @backend (plan.stops_task); @test added tests; @reviewer-cold and @reviewer passed; @scribe updated maestro-architecture, installing-maestro, plugin-libs-parity skills.

Verified (uncommitted tree on HEAD 651b0bf1, after the host ran `pnpm --dir <WT> refresh:runtime`): parity.test.ts + 13 affected files, 280/280 pass; typecheck pass. Full verification left to the landing (merge turn `tested`).

Host-run files in this change: .claude/scripts/**, .claude/skills/**, .claude/maestro.json (runtimeVersion stamp) — merge needs the user's recorded answer.

Proposed commit message:

```
feat(maestro): print each orchestrator stop's full instructions when first reached (373)

Move the manager review, human review, approval (approval check,
approvals_in_manager, manager_approval), questions-to-manager, blocked and
per-issue handoff-issues bodies out of the always-loaded orchestrator Step 3
into `maestro-task-status.cjs stop <name> [--full]` (renderStop in
src/core/stop-instructions.ts). The template keeps each trigger, first
command and the hard rules; STOP:/ASK: lines and approval-request/-check
output repeat the command. Variants follow the worker's recorded launch
settings; the full body prints once per run (keyed by the active task),
then a one-line reminder. Template 45,534 -> 32,005 bytes.

Plugin 0.16.135; libs and .claude/scripts mirrors refreshed.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```


## Merge stop

Commit: 4b40a0cebdf04f17969d9e67d1436f8840d24988 (task commit ab1587fb + merge of handed base 36901c09; plugin.json conflict resolved to 0.16.137, plugin libs rebuilt with no change).

Verified: `tested --base 36901c09` on 4b40a0ce — full verification green on it (`pnpm verify` exit 0; log .claude/logs/verify-20261219T184754.log). The first run was red on one test (verify-runs.test.ts:855, a regex that also matched a "3 MB" RAM figure, unrelated to 373); the manager routed it as temporary and the one rerun passed with nothing changed.

Merge plan: the host merges task-373 at 4b40a0ce into the default branch through `maestro-task-status.cjs merge` (printed host command). Host-run files touched: .claude/scripts/** (mirrors incl. new lib/maestro-stop-instructions.cjs), .claude/skills/** (rendered maestro SKILL.md, docs), .claude/maestro.json (runtimeVersion) — needs the user's recorded answer.
