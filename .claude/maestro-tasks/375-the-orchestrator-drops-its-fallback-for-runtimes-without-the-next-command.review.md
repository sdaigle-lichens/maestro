# 375 — direction brief (manager review, round 1)

## Goal
Drop the orchestrator's "A runtime without `next`" fallback (the manual handoff-issues / plan-step pending / resume-target routing) from the "No action line arrived" paragraph, after first confirming in code that install/update cannot leave a project's template newer than its scripts.

## Deviations
None. The gate passed, so the removal went ahead.

## Decisions
- Gate evidence: both installers sync the template's managed regions and copy the runtime scripts from the same plugin root in the same run, and stamp runtimeVersion last (plugins/maestro/scripts/maestro-install.js:1564-1586, :1653; apps/maestro/src/core/install.ts:1066-1080, :1206). Only these two write the managed regions. /maestro-update step 3 (render-orchestrator) changes only HANDOFFS. A half-finished install is caught by maestro-check-runtime. One state not covered: a template hand-copied newer than its scripts, which no code path produces.
- Each case the fallback handled is covered by `next` (settleHandback/nextAction): success → advancePlan; loop-back → resetFrom raises the round; resume with deliver/superseded/write → resumeHandover's NEXT: SendMessage; empty target → NEXT: Task; missing payload → handback-judge records it, `next` prints ASK:, `stop handoff-issues` says to resume the sender.
- The rendered .claude/skills/maestro/SKILL.md was hand-matched (render-orchestrator does not refresh STEPS). Parity test passes. refresh:runtime still runs on the host at landing.

## Touches
- plugins/maestro/templates/maestro/SKILL.md (one sentence removed)
- .claude/skills/maestro/SKILL.md (same removal)
- apps/maestro/test/core/orchestrator-template-commands.test.ts (removed the "resume-target fallback order (361)" block, which pinned only the removed rule)
- plugins/maestro/.claude-plugin/plugin.json 0.16.137 → 0.16.138

## Sibling impact
Follows 373 (stops print their full instructions on demand). Touches the same template paragraph area, nothing else in the epic.

## Questions
None.
