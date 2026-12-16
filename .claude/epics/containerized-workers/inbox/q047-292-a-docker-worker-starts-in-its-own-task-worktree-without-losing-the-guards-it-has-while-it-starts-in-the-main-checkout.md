# Question q047: 292-a-docker-worker-starts-in-its-own-task-worktree-without-losing-the-guards-it-has-while-it-starts-in-the-main-checkout.md

- Task: 292-a-docker-worker-starts-in-its-own-task-worktree-without-losing-the-guards-it-has-while-it-starts-in-the-main-checkout.md
- Question file: /tmp/claude-501/292-question.md
- Written: 2026-12-16T20:02:26.840Z
- From session: containerized-workers-292

# Question for the manager on task 292

Confidence check scored 0.75, below the 0.9 gate. The blockers 290, 222 and 294 are all `done`. Parts 2 and 6 of the ticket are design stops that need a user decision.

## What I need decided

How should I run the two design stops (part 2: settings, hooks and the security trade-off; part 6: resume)?

1. I read the concept skills, EPIC.md, and 290's and 294's merged changes, and probe Claude Code under a throwaway HOME. I then bring the options, the rejected alternatives and the security trade-off for approval.
2. Or the manager or the user already has a preference on part 2 or part 6 that I should design toward.

## What I will assume otherwise

Option 1: I do the design work myself and present it to the user for approval. I build nothing before the approval.
