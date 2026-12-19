# Manager review — task 372, round 1 (direction brief)

## Goal
Make the refresh hand-off cost less: one-line template pointer, full instruction only in land-the-task step 5, the manager combines waiting refresh requests into one `!` line, and briefs are recommended to stay about 2 KB.

## Deviations
None from the ticket. To keep the manager SKILL.md word count from going up (12681 → 12669), sentences in its merge section were tightened. One repeat of "never ask a worker to rebase" was dropped; the rule is still stated in the conflicts paragraph and in merge-turn step 2.

## Decisions
- Template: the refresh part of the containerized-worker bullet is now one line (never run it in the container; land-the-task step 5 says how). The rest of the bullet (node_modules, worker_image, Docker) is unchanged.
- land-the-task step 5 keeps: the exact `pnpm --dir <WT> refresh:runtime` on the host via `!`, never plain, one reason clause, relay through the manager, wait for the reply, then parity and affected tests.
- Manager skill: a combined `&&` line in merge-plan order, never the main checkout, no waiting for siblings, a reply and parity re-run for each worker.
- 2 KB is a recommendation for the direction brief and the human-review file. Nothing enforces it.
- worker-runtime.ts is unchanged. plugin.json is 0.16.132.

## Touches
plugins/maestro/templates/maestro/SKILL.md, plugins/maestro/skills/land-the-task/SKILL.md, plugins/maestro/skills/maestro-manager/SKILL.md, plugins/maestro/.claude-plugin/plugin.json. Rendered .claude/skills/maestro/SKILL.md waits for the host refresh.

## Sibling impact
Per the ticket, this merges after A and re-applies its manager SKILL.md edits on top of A's rewording. launch-failed-355 also caps the manager SKILL.md's character length, and this change is only about 7 characters under that cap, so a sibling that adds text there will hit it.

## Questions
None.

Commit: none yet (uncommitted). Run: typecheck, check, 52 affected test files. 3 of them fail only because the rendered file is out of date until the host refresh:runtime. Full verification left to the landing.
