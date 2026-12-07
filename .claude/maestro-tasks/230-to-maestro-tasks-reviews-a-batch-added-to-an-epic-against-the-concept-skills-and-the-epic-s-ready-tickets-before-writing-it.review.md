## Goal
Task 230: to-maestro-tasks plan review runs automatically for a batch added to an epic with ready or running tasks; plan-reviewer gets four new checks (already covered, against a documented rule, overlapping idea with a sibling, unverifiable criterion); Step 3 quiz names them; every run checks unclaimed ready tasks and proposes add-only amendments; an unnamed epic in a project with epics is asked once (none default).

## Deviations
None from the ticket. No new tests (user agreed). Frontmatter description of to-maestro-tasks (~1000 chars) left as is: a test pins its trigger words; a trim belongs in a separate task.

## Decisions
- Extended the existing table in plan-review.md and bullets in plan-reviewer.md; no parallel section.
- 'already covered by <where>' matches task 224's post-mortem wording (224 has landed).
- sync re-stamps task bodies on the host and is skipped in a container, so no script change; amendment is host-only.
- Plugin patch bump 0.16.32 -> 0.16.33; no refresh:runtime needed.

## Touches
plugins/maestro: skills/to-maestro-tasks/SKILL.md (Step 2 queue check, Step 3 four-check line), references/plan-review.md, references/epics.md (Choosing the epic, Amending a ready task, Gate 2), agents/plan-reviewer.md, .claude-plugin/plugin.json.

## Sibling impact
Plugin version overlaps with 235 (merge 230 first, 235 rebases) and 217, 218, 222, 225, 228 (second to merge rebases). Wording shared with 224, landed.

## Questions
None.
