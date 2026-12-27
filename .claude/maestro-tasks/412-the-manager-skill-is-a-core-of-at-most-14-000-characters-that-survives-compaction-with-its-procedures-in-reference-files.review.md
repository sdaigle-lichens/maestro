# Manager review — 412 (round 1)

## Goal
Make maestro-manager SKILL.md a core that compaction keeps whole (14,000-character cap), with each procedure in a references/ file the manager reads when that event happens.

## Deviations
- None from the ticket. The core is 13,759 characters. Nothing needed a blocked proposal, because no rule was dropped.
- epics.ts needed no change, so the plugin libs were not rebuilt.

## Decisions
- New reference files, one per event group: opening, lone-task, epic-boundaries, spawning, reports (the loop, blocked, switch-back, settled decisions), approvals, merging (with the merge turn), pull-requests, cleanup, manager-review, other-epics.
- Existing reference files: containerized-worker takes the worker's question. post-mortem-review is retitled.
- The core holds: the load rule, the command form (the only use of the skill-folder variable), rules that never bend with the user-only list word for word, an "At every turn" section (plain questions, the marker line, restating, reading reports before replying, doorbell safety), the event table, a short loop, and what the manager does not do.
- Scenario measurement: 182,640 characters before and 110,868 after, references counted on both sides. That is 71,772 fewer, about 39%.

## Touches
- plugins/maestro/skills/maestro-manager/SKILL.md and references/*.md
- plugins/maestro/scripts/maestro-epic-channel.cjs (the doorbell's reload wording)
- maestro-epic.cjs: its hint now points to closed-manager.md "Opening another epic's closed manager"
- maestro-task-status.cjs: its hint now points to containerized-worker.md "Merging its task"
- plugin.json: 0.16.163 → 0.16.164
- New test: apps/maestro/test/core/maestro-manager-core-412.test.ts
- 17 existing tests now read the file their rule lives in
- .claude/rules/maestro-manager-size-caps.md and .claude/skills/updating-maestro/SKILL.md

## Sibling impact
Other token-saving tasks that edit the manager skill must now edit the core or the right reference file. The core has 241 characters of headroom.

## Questions
- Is so little headroom (241 characters) acceptable, or should more text move out of the core now?
