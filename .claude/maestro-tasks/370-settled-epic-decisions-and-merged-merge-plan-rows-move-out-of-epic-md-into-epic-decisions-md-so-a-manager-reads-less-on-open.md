# Settled epic decisions and merged merge-plan rows move out of EPIC.md into EPIC-decisions.md, so a manager reads less on open

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

The maestro-manager skill (and the epic guidance in to-maestro-tasks where it lists an epic's files) gains a rule: when every task a decision line names has merged, the manager moves that line into `.claude/epics/<slug>/EPIC-decisions.md` and leaves one pointer line in EPIC.md (for example `- 361 scribe lane: see EPIC-decisions.md`). Merged rows of the merge-plan table move too. EPIC.md keeps the goal, scope, open decisions, the standing rules that span tasks (quality bar, Hold, Version, Shared files and the like) and the rows of tasks not merged yet. Lines that mix merged and unmerged tasks stay. The skill's reading rules ("Answer from what you have", the direction review) say to open EPIC-decisions.md when a question or brief touches a moved point. The "Merge plan first" passage is reworded, not extended: the table holds one row per task not merged yet, merged rows live in EPIC-decisions.md, and a remaining row that cites a moved task does not make the table stale. This is skill text only: no code reads decisions from EPIC.md (only `## Goal` is parsed). The worker does NOT migrate any real epic's EPIC.md; the manager moves token-saving's own file after this lands. Includes a plugin.json patch bump and the developer doc for epics (task-queue's epics sub-concept) where it describes an epic's files. The user approves the commit (skill change).

## Acceptance criteria

- [ ] The manager skill states when a decision line or merge-plan row moves (every task it names has merged), what stays (goal, scope, open decisions, standing rules, unmerged rows, mixed lines) and the pointer-line form.
- [ ] The reading rules say when to open EPIC-decisions.md.
- [ ] The "Merge plan first" passage says the table holds one row per unmerged task and that a remaining row citing a moved task is not a stale table.
- [ ] The word count of plugins/maestro/skills/maestro-manager/SKILL.md does not go up (new detail goes into an existing references/ file or replaces text).
- [ ] Tests that pin manager SKILL.md wording still pass, or are updated only where the rule they guard survives in the new wording.
- [ ] No real epic's EPIC.md is changed on the task branch.
- [ ] plugins/maestro/.claude-plugin/plugin.json gets a patch bump; full verification is green at the landing.

## Touched surfaces

- plugins/maestro/skills/maestro-manager/SKILL.md and possibly one references/ file
- plugins/maestro/skills/to-maestro-tasks/references/epics.md (where it lists an epic's files)
- .claude/skills/task-queue/sub-concepts/epics.md (developer doc)
- plugins/maestro/.claude-plugin/plugin.json (version; whoever merges bumps)
- parallel OK with B; merge order A then C (both edit manager SKILL.md); C merges main in its merge turn after A lands, re-applies its manager SKILL.md edits on top of A rewording, re-bumps plugin.json and has the host run refresh:runtime (never rebased)

## Blocked by

None — can start immediately
