# Question q032: 370-settled-epic-decisions-and-merged-merge-plan-rows-move-out-of-epic-md-into-epic-decisions-md-so-a-manager-reads-less-on-open.md

- Task: 370-settled-epic-decisions-and-merged-merge-plan-rows-move-out-of-epic-md-into-epic-decisions-md-so-a-manager-reads-less-on-open.md
- Question file: /tmp/claude-501/q-370-route.md
- Written: 2026-12-19T15:19:57.661Z
- From session: token-saving-370

# Task 370: routing after @scribe PARTIAL

**Need decided:** how to finish the plugin edits. I routed this to the Documentation workflow (@scribe only), but @scribe may not edit plugins/ or plugin.json. It ended with "HANDOFF: PARTIAL: a code change or published plugin doc the scribe may not make", which has no edge in that workflow.

**Done so far:** @scribe edited .claude/skills/task-queue/sub-concepts/epics.md (the dev doc) and drafted the exact text for the rest, with a net word delta of 0 on the manager SKILL.md (12681 words).

**Still to do:** apply the drafted edits to plugins/maestro/skills/maestro-manager/SKILL.md and plugins/maestro/skills/to-maestro-tasks/references/epics.md, bump plugin.json 0.16.130 to 0.16.131, then run the wording-pin tests.

**What I would do if unanswered:** switch to "Backend - Simple" (@backend → manager review → @test → @scribe). @backend applies the drafts and the bump, you review the direction, and @test runs the pinned SKILL.md tests.

Options:
1. Switch to "Backend - Simple" (recommended). It has the reviewed path and a test step; the cost is one more agent round.
2. Dispatch one @backend outside the workflow to apply the drafts, then continue under Documentation. This is faster, but there is no manager review and no test step in the plan.
3. Stop the task here.
