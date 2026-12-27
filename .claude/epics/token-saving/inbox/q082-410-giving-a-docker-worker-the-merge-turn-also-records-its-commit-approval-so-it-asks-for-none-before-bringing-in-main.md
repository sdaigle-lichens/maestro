# Question q082: 410-giving-a-docker-worker-the-merge-turn-also-records-its-commit-approval-so-it-asks-for-none-before-bringing-in-main.md

- Task: 410-giving-a-docker-worker-the-merge-turn-also-records-its-commit-approval-so-it-asks-for-none-before-bringing-in-main.md
- Question file: .claude/maestro-tasks/notes/410-giving-a-docker-worker-the-merge-turn-also-records-its-commit-approval-so-it-asks-for-none-before-bringing-in-main.question-4.md
- Written: 2026-12-27T01:44:16.781Z
- From session: token-saving-410

# 410: the hand-saved test file needs one change by the user, then a format run

Per q081 step 4, every change the file needs is collected here.

**Status:** @test ran the user's saved file: 23 of 25 tests passed, type check passed.
- One failure was a real backend defect (a user's answer at the tip could be hidden by a newer manager record). @backend has fixed it in round 2. That test now passes, and the cold re-review is running.
- The other failure is the test's own wrong assertion. It is the only content change the file needs.

**Change 1 (content, the user edits it by hand)** in /Users/samuel-d/Documents/gits/maestro-task-410/apps/maestro/test/core/merge-turn-handover-410.test.ts, line 495:
- old: `    expect(manager).toMatch(/approval check[\s\S]*only when it fails/i);`
- new: `    expect(manager).toMatch(/approve --merge-turn[\s\S]*records the commit approval for the worker's branch tip/);`

@backend checked that the new pattern matches the manager's references/containerized-worker.md and the old one does not.

**Change 2 (formatting only).** Prettier flags long lines. Your last message allowed the project's one-file format recipe. That recipe is `just format-file <file>` at the repository root; @test looked for it in apps/maestro and did not find it, so it has not run. The plan: after the user saves change 1, @test runs `just format-file apps/maestro/test/core/merge-turn-handover-410.test.ts` from the worktree root, then the tests, type check and `just lint-file`. The user can run it instead if you prefer: `! cd /Users/samuel-d/Documents/gits/maestro-task-410 && just format-file apps/maestro/test/core/merge-turn-handover-410.test.ts`.

**If unanswered:** I wait for word that change 1 is saved. The cold re-review goes on meanwhile; @test, @reviewer and @scribe wait.
