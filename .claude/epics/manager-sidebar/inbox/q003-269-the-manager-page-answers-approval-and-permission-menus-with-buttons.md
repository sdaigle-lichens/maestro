# Question q003: 269-the-manager-page-answers-approval-and-permission-menus-with-buttons.md

- Task: 269-the-manager-page-answers-approval-and-permission-menus-with-buttons.md
- Question file: .claude/maestro-tasks/notes/269-cold-review-blocked.md
- Written: 2026-12-18T15:36:28.286Z
- From session: manager-sidebar-269

# 269: blocked, the default workflow cannot route to @reviewer-cold

You directed a @reviewer-cold step for this diff, which guard-diff-check marks cold-review. I cannot route to it under the workflow this run uses, so I am stopping here, as you said, rather than going around it.

- **Why:** the run uses the `default` workflow (@backend → @frontend → manager review → @test → @reviewer → @scribe). It has no @reviewer-cold node and no edge to one. Only the `Backend` workflow has the `on-track, and guard-diff-check prints cold-review` edge to @reviewer-cold. That workflow has no @frontend step, but this task's renderer half is already built.
- **What it needs:** a user decision, since it changes the workflow or sends an agent outside it. Options:
  1. The user adds the same cold-review condition edge (manager_review-1 → reviewer-cold, with reviewer-cold → test and the FAIL loops) to the `default` workflow. I then re-record the workflow and take that edge on this pass.
  2. The user authorises a one-off @reviewer-cold dispatch outside the workflow for this run. I add it to the plan before @test and route its FAIL back to @backend or @frontend.
- **If unanswered:** I do nothing. I don't dispatch @reviewer-cold, and I don't continue past @test to @reviewer.
- **Side note:** @test was dispatched right after the on-track verdict, before this direction arrived, and is still writing tests. @reviewer-cold is meant to review before tests are written. Should I stop @test until the cold review is done? If unanswered, I let it finish: its tests are kept either way, and a cold-review FAIL would loop them back.
