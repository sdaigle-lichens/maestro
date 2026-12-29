# 428 — manager review, round 1 (direction brief)

## Goal
Drop `more:` as a standing reply field (add it only when a decision-changing fact is missing, form `more: <receiver>/<file>`). Add the reply limit and field names to the test and builder agent files. Scribe stops listing unchanged files. A Docker worker sends one done report, after the commit (or a blocked report if the commit is refused). The container landing reference groups read-only git checks into one call.

## Deviations
- @backend: "Dropped template Step 6 mark-task-done clause and older prior seeds." The ticket asks to keep the old seeded formats as prior versions. Dropping *older* prior seeds may conflict with that; the test step will check that an unedited project copy still updates.
- Backend seed is 54 chars longer than its pre-425 body (the limit is ≤200 added chars per agent file).
- Two tests outside the listed set were fixed: report-defaults, test-known-gaps.

## Decisions
- Plugin bumped to 0.16.178 (patch). Libs rebuilt.
- The parity test fails here only because of 3 stale `.claude/scripts/lib` mirrors. It needs the host to run `pnpm refresh:runtime` in the worktree (never run in the container).

## Touches
apps/maestro/src/core/{report-defaults,runtime-instructions}.ts; plugins/maestro/agents/{backend,frontend,infra,mobile,refactor,reviewer,scribe,test}.md; plugins/maestro/templates/maestro/SKILL.md + .claude/skills/maestro/SKILL.md; land-the-task/references/containerized-worker.md; .claude/agents/{test,scribe,reviewer--cold-review}.md; .claude/reports/{backend,frontend,scribe,test}.md; .claude/agent-forks.json; maestro-architecture and task-queue sub-concepts; generated libs; plugin.json; 2 tests.

## Sibling impact
427 overlaps on plugin.json and the generated libs: whoever merges second bumps and rebuilds (per the ticket).

## Questions
1. Is dropping the older prior seeds (keeping only the latest prior version) acceptable, or should every earlier seed stay?
2. Is dropping the Step 6 mark-task-done clause from the template within scope? The ticket says mark-task-done closes after the done report.
