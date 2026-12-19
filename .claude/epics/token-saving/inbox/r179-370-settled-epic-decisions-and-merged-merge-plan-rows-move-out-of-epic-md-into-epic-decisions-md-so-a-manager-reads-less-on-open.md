# Report r179: 370-settled-epic-decisions-and-merged-merge-plan-rows-move-out-of-epic-md-into-epic-decisions-md-so-a-manager-reads-less-on-open.md

- Task: 370-settled-epic-decisions-and-merged-merge-plan-rows-move-out-of-epic-md-into-epic-decisions-md-so-a-manager-reads-less-on-open.md
- Written: 2026-12-19T15:31:10.539Z
- From session: token-saving-370

Outcome: task 370 is done and committed on task-370 at b9462a4952f46e7d602a65967c61198c9003ef74. The commit was approved by the user's recorded answer (r178).

Changes:
- The maestro-manager SKILL.md has a new "Settled decisions" rule: a decision line or merge-plan row whose named tasks have all merged moves to EPIC-decisions.md, leaving a pointer line in EPIC.md.
- Both reading rules open EPIC-decisions.md for moved points.
- "Merge plan first" holds one row per unmerged task, and a remaining row citing a moved task is not stale. The pre-spawn overlap rule is kept (m027).
- The to-maestro-tasks epics reference and the task-queue epics developer doc follow.
- epic-wording-201 has 4 new wording pins.
- plugin.json goes from 0.16.130 to 0.16.131.

What was run and the results:
- 35 wording-pin test files: 898 passed, 1 skipped.
- epic-wording-201: 9 passed.
- parity.test.ts: 44 passed, so no refresh:runtime is needed.
- prettier --check on the changed files: passed.
- SKILL.md is 12663 words (base 12681) and 79547 characters (base 79549).
- No .claude/epics/*/EPIC.md changed.

Full verification is left to the landing (the tested run in the merge turn).

Version rule: every change under plugins/maestro bumps plugin.json by a patch. Re-bump it at the merge turn against the default branch's version (368 lands 0.16.131 first).

Findings: four sentences were cut from "Merge plan first" and nearby to pay for the words. No test pins any of them, and the manager approved three of the cuts and restored the fourth (the overlap rule).

Post-mortem: p051. I routed the task to the Documentation workflow, whose @scribe may not edit plugins/. That led to question q032 and a switch to Backend - Simple.

Suggested ticket changes: none. Migrating the real token-saving EPIC.md is the manager's job after this lands.
