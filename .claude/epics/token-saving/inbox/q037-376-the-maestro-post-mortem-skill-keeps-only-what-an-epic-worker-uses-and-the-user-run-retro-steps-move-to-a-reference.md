# Question q037: 376-the-maestro-post-mortem-skill-keeps-only-what-an-epic-worker-uses-and-the-user-run-retro-steps-move-to-a-reference.md

- Task: 376-the-maestro-post-mortem-skill-keeps-only-what-an-epic-worker-uses-and-the-user-run-retro-steps-move-to-a-reference.md
- Question file: /tmp/claude-501/376-q1.md
- Written: 2026-12-19T18:03:27.601Z
- From session: token-saving-376

# 376: workflow cannot make the change

The task is routed to the "Documentation" workflow (@scribe only). The scribe ended with `HANDOFF: partial` and edited nothing. Every edit the ticket names is under plugins/maestro/ (the post-mortem SKILL.md, a new references/ file, the manager's post-mortem-review.md and the plugin.json patch bump), and the scribe may not change plugins/. No condition edge handles that label.

Candidate routes:
1. **Switch to "Backend - Simple"** (@backend → manager review → @test → @scribe). @backend can edit plugins/, and the manager review and test steps are kept. Trade-off: it adds a manager-review round and a test step for a markdown-only change.
2. **Switch to "Backend"** (the same path plus @reviewer). Trade-off: a fuller review than a text move needs.
3. **Stop** and leave the task unclaimed.

If unanswered, I would take option 1, "Backend - Simple".
