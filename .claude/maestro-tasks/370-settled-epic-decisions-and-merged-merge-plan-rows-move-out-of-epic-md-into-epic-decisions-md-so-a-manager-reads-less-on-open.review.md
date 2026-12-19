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

## Commit request (stop: commit)

Commit on task-370, on top of bc84c00f965af68611864fc2f26c3592f69f1147. Files, staged by path:
- .claude/skills/task-queue/sub-concepts/epics.md
- apps/maestro/test/core/epic-wording-201.test.ts
- plugins/maestro/.claude-plugin/plugin.json
- plugins/maestro/skills/maestro-manager/SKILL.md
- plugins/maestro/skills/to-maestro-tasks/references/epics.md

This changes a skill (the manager SKILL.md), so the user approves it.

Run on the working tree: 35 wording-pin test files (898 passed, 1 skipped), epic-wording-201 (9 passed, 4 of them new), parity.test.ts (44 passed), and prettier --check on the changed files. SKILL.md is 12663 words (base 12681) and 79547 characters (base 79549). No .claude/epics/*/EPIC.md changed. Full verification is left to the landing (the tested run in the merge turn).

Corrections since round 1: the overlap rule is restored in "Merge plan first", per the m027 note.

Proposed message:

```
docs(maestro-manager): move settled epic decisions and merged merge-plan rows to EPIC-decisions.md (370)

The manager skill now moves a decision line or merge-plan row whose named
tasks have all merged into .claude/epics/<slug>/EPIC-decisions.md, leaving
a pointer line in EPIC.md. Its reading rules open EPIC-decisions.md for
moved points. "Merge plan first" now holds one row per unmerged task and
keeps the pre-spawn overlap rule. The to-maestro-tasks epics reference and
the task-queue epics doc follow. New wording pins in epic-wording-201.
plugin.json 0.16.130 -> 0.16.131 (re-bumped at the merge turn).

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

## Commit request (stop: commit), merge turn: version re-bump

The handed base 8bd30a42 was merged into task-370 cleanly (merge commit 02f78cbd). The base already carries plugin.json 0.16.131 from task 368, so this commit re-bumps it by a patch to 0.16.132, per the plugin-publishing version rule. That is the only file changed: plugins/maestro/.claude-plugin/plugin.json.

Proposed message: `chore(maestro): bump plugin to 0.16.132 for 370 after merging 8bd30a42`

Next, the tested run is the full verification against base 8bd30a42 on the resulting commit. Full verification is left to the landing (that run).

## Merge request (stop: merge)

Commit b1adb45d46d250a00b98c37a2d8a703741b38875 on task-370. It contains the handed base 8bd30a42 (merge commit 02f78cbd) plus the plugin.json re-bump to 0.16.132.

Run on it: `tested`, which runs `pnpm verify` (verify_command) and exited 0, recorded GREEN. Full verification is green on it. Log: /Users/samueldaigle/Documents/gits/maestro/.claude/logs/verify-20261219T153539.log

Merge plan: the host merges task-370 into the default branch with --no-ff, through the docker-merge path the manager runs. The branch changes .claude/skills/task-queue/sub-concepts/epics.md, a file under .claude/skills/, so the merge needs the user's recorded answer (host-run change).
