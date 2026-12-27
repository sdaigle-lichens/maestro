# Question q084: 410-giving-a-docker-worker-the-merge-turn-also-records-its-commit-approval-so-it-asks-for-none-before-bringing-in-main.md

- Task: 410-giving-a-docker-worker-the-merge-turn-also-records-its-commit-approval-so-it-asks-for-none-before-bringing-in-main.md
- Question file: .claude/maestro-tasks/notes/410-giving-a-docker-worker-the-merge-turn-also-records-its-commit-approval-so-it-asks-for-none-before-bringing-in-main.question-6.md
- Written: 2026-12-27T01:53:14.397Z
- From session: token-saving-410

# Task 410: host refresh before the commit request

The plugin changes are complete and every agent step has passed (the final review passed; the report is r346). Before the commit approval request, the land-the-task step 5 for a containerized worker needs this run on the host, once, by the user:

    ! pnpm --dir /Users/samuel-d/Documents/gits/maestro-task-410 refresh:runtime

That refreshes this worktree's .claude/scripts mirrors and the rendered orchestrator. Do not run plain `pnpm refresh:runtime`, which would refresh the main checkout.

What I need: please relay it to the user, and tell me once it has run. Then I re-run the parity test and the affected tests, and send the commit approval request.

If the refresh can't be run, I would otherwise send the commit request with the parity test still red. A failure caused only by the missing refresh is not a red suite, but I'd rather not.
