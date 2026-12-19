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

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q032 (2026-12-19T15:20:08.643Z)

Question:

> # Task 370: routing after @scribe PARTIAL
>
> **Need decided:** how to finish the plugin edits. I routed this to the Documentation workflow (@scribe only), but @scribe may not edit plugins/ or plugin.json. It ended with "HANDOFF: PARTIAL: a code change or published plugin doc the scribe may not make", which has no edge in that workflow.
>
> **Done so far:** @scribe edited .claude/skills/task-queue/sub-concepts/epics.md (the dev doc) and drafted the exact text for the rest, with a net word delta of 0 on the manager SKILL.md (12681 words).
>
> **Still to do:** apply the drafted edits to plugins/maestro/skills/maestro-manager/SKILL.md and plugins/maestro/skills/to-maestro-tasks/references/epics.md, bump plugin.json 0.16.130 to 0.16.131, then run the wording-pin tests.
>
> **What I would do if unanswered:** switch to "Backend - Simple" (@backend → manager review → @test → @scribe). @backend applies the drafts and the bump, you review the direction, and @test runs the pinned SKILL.md tests.
>
> Options:
> 1. Switch to "Backend - Simple" (recommended). It has the reviewed path and a test step; the cost is one more agent round.
> 2. Dispatch one @backend outside the workflow to apply the drafts, then continue under Documentation. This is faster, but there is no manager review and no test step in the plan.
> 3. Stop the task here.

Answer:

> Option 1: switch to "Backend - Simple". Hand @backend the scribe's drafted text as it stands (manager SKILL.md word delta 0, to-maestro-tasks epics reference) plus the plugin.json patch bump, and keep the manager review and the @test run of the wording-pin tests. Do not dispatch an agent outside the workflow. Keep the scribe's dev-doc edit. The commit approval is the user's (skill change).
