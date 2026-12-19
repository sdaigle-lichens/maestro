# 359 — manager review brief (round 1)

## Goal
`maestro-task-status.cjs plan <labels...>` re-recording a plan keeps each matching step's status instead of resetting all to pending (post-mortem p038).

## Deviations
- @backend wrote no new tests; the tests covering every acceptance criterion are left to @test (next step, hints in the channel file).
- Parity test fails until the host runs `pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-359 refresh:runtime` (read-only .claude/scripts in this container); will be asked before the commit stop.

## Decisions
- Labels match in order: the k-th copy maps to the old k-th copy only when both plans hold that label the same number of times; otherwise every copy stays pending (the "ambiguous" case). New labels pending, removed labels dropped.
- A finished review stop (manager/human review) reopens when an unfinished step now runs before it that did not before (new, ambiguous or moved ahead). A step already pending before it (e.g. after a loop-back that kept the manager review done) does not reopen it.
- `loopbacks` kept; the routed loop-back target dropped (positions change); `created_at` refreshed as before.
- `plan-step <label> pending` and the mark-task-done refusal unchanged.
- CLI prints "Kept from the earlier plan" / "Reopened" lines; falls back to a fresh plan on a stale bundle.

## Touches
- apps/maestro/src/core/plan.ts (guarded: new `rerecordPlan`)
- apps/maestro/src/core/plugin-entries/maestro-session.ts (export)
- plugins/maestro/scripts/maestro-task-status.cjs (plan command)
- plugins/maestro/scripts/lib/maestro-session.cjs (rebuilt)
- plugins/maestro/templates/maestro/SKILL.md (one sentence)
- plugins/maestro/.claude-plugin/plugin.json (0.16.124 → 0.16.125)

## Sibling impact
- maestro-task-status.cjs also touched by 350 (already merged; this branch is on it). Merge order with the "A" task: this task rebases, re-bumps above A and reruns refresh:runtime.
- plan.ts is guarded: the cold review (reviewer-cold) is expected after this stop.

## Questions
- None.

## Verified
- Uncommitted working tree on task-359 (base 38c33a1f). typecheck, lint, Prettier check and the existing plan tests (plan-357-forward-review, next-action-348, next-action-348-hooks, plan-reviewer-157) pass; parity fails pending the host refresh. Full verification left to the landing.


## Commit stop

Commit on task-359 (from base 38c33a1f), staging exactly these files:
- .claude/maestro.json
- .claude/scripts/lib/maestro-session.cjs
- .claude/scripts/maestro-task-status.cjs
- .claude/skills/maestro-architecture/SKILL.md
- .claude/skills/maestro/SKILL.md
- .claude/skills/task-queue/SKILL.md
- apps/maestro/src/core/plan.ts
- apps/maestro/src/core/plugin-entries/maestro-session.ts
- plugins/maestro/.claude-plugin/plugin.json
- plugins/maestro/scripts/lib/maestro-session.cjs
- plugins/maestro/scripts/maestro-task-status.cjs
- plugins/maestro/templates/maestro/SKILL.md
- scribe-output/maestro-architecture.ast.json
- scribe-output/task-queue.ast.json
- apps/maestro/test/core/rerecord-plan-359.test.ts

Verified on this tree (uncommitted, base 38c33a1f) after the host refresh:runtime: parity.test.ts + rerecord-plan-359 + plan-357-forward-review + next-action-348 + next-action-348-hooks + plan-reviewer-157 + run-script: 7 files, 170 tests passed; typecheck, lint, Prettier check passed earlier (backend/reviewer). Full verification left to the landing.

Note: the change touches host-run files (.claude/scripts/**, .claude/skills/**, .claude/maestro.json runtimeVersion stamp) via the refresh and the scribe's developer-skill edits.

Proposed commit message:

```
fix(plan): re-recording a plan keeps the steps already finished (359)

`maestro-task-status.cjs plan` re-recording over an existing plan now carries
each matching step's status (labels matched in order; ambiguous or new labels
pending; removed labels dropped), reopens a finished review stop when an
unfinished step now runs before it, and keeps the loop-back count.
rerecordPlan in plan.ts, tests in rerecord-plan-359.test.ts, template sentence,
developer skills updated, plugin 0.16.125, libs and mirrors refreshed.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```
