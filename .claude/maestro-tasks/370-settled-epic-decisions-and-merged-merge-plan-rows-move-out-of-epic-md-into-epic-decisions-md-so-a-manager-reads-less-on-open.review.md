# Direction brief: task 370 (round 1)

## Goal
The manager skill gains a rule: once every task a decision line or merge-plan row names has merged, the manager moves that line or row into `.claude/epics/<slug>/EPIC-decisions.md` and leaves a pointer line in EPIC.md. The reading rules point to EPIC-decisions.md, and "Merge plan first" is reworded to say the table holds one row per unmerged task. This is skill text only.

## Deviations
- The workflow was switched from Documentation to Backend - Simple, per q032.
- To keep SKILL.md's word count from going up (and, per launch-failed-355, its character count), these sentences were removed. No test pins them, and each rule is still covered elsewhere:
  - The "Where two unordered tasks overlap… add a blockedBy edge or a merge order" sentence. The direction review still flags an overlap with no recorded merge order, and to-maestro-tasks still runs its parallel-safety check.
  - "Spawn only according to it…" became "spawn in the table's order".
  - The start-boundary detail "due only just before the first workers; on a resume prints not due / already ran". The Epic boundaries section already says this.
  - ", or `git remote set-head origin <branch>` for another integration branch". The refusal messages print that command themselves.
- to-maestro-tasks/references/epics.md has no list of an epic's files, so only its "Expanding an epic" source line names EPIC-decisions.md.

## Decisions
- New "## Settled decisions" section in the manager skill, placed before "## Opening or resuming an epic". Mixed lines stay in EPIC.md, and so do the goal, scope, open decisions, standing rules and unmerged rows.
- Both reading rules add "(`EPIC-decisions.md` for moved points)".
- plugin.json goes from 0.16.130 to 0.16.131.
- No real EPIC.md is touched.

## Touches
- plugins/maestro/skills/maestro-manager/SKILL.md (12681 → 12663 words)
- plugins/maestro/skills/to-maestro-tasks/references/epics.md
- .claude/skills/task-queue/sub-concepts/epics.md (developer doc: the epic's files list, plus the merge-plan row wording)
- plugins/maestro/.claude-plugin/plugin.json

## Sibling impact
Task C also edits the manager SKILL.md. Per the merge plan it merges after this one and re-applies its edits on top of this wording.

## Questions
None.

## Verified
Uncommitted changes on top of bc84c00f. Run on them: 24 wording-pin test files (562 passed, 1 skipped), plus `pnpm --filter maestro check`, which passed. Full verification is left to the landing.
