# Question q061: 326-the-epic-manager-sends-any-manager-message-to-a-docker-worker-with-one-epic-command-so-the-approval-guard-never-stops-its-reply-and-the-user-never-has-to-type-it.md

- Task: 326-the-epic-manager-sends-any-manager-message-to-a-docker-worker-with-one-epic-command-so-the-approval-guard-never-stops-its-reply-and-the-user-never-has-to-type-it.md
- Question file: .claude/maestro-tasks/notes/326-question-guard-once-321-clean-base.md
- Written: 2026-12-17T16:31:57.593Z
- From session: containerized-workers-326

# Task 326: guard-once-321 on a clean base, with all of 326's changes stashed (q060 check)

**Result: it still fails on a clean base.** 4 failed, 7 passed (11): the same 4 approval-guard denials as before (lines 169, 201, 231, 253, each `expected false to be true`).

**What I ran, in /Users/samueldaigle/Documents/gits/maestro-task-326:**
1. `git stash push -u -m q060-check-326-<timestamp>`. It stashed every change, untracked files included, and `git status --short` was then empty, at HEAD 0e28f7ea. Git also printed `Unable to create '.../maestro/.git/packed-refs.lock': Read-only file system` twice, but the stash entry was created (3495e30a).
2. In apps/maestro: `pnpm exec vitest run test/core/guard-once-321.test.ts` → exit 1, 4 failed and 7 passed.
3. I restored with `git stash apply 3495e30a` instead of a bare `stash pop`, because the stash stack is shared with other sessions. `git status --short` and `git diff --stat` were then identical to before: the 12 modified and 4 untracked files. Then I dropped that entry by its tag. Stash entries still carrying the tag: 0.

**Conclusion:** none of 326's changes cause the failure. It fails on the unchanged base 0e28f7ea inside this container, while worker 325's container passes it. So the difference is in this container or its worktree setup (for example the "worktree NOT ready ... no commit grant written" warning at launch), not in the code.

By your q060 plan, the ticket is now written. 326 stays paused, with its changes back in place, until you say whether it resumes with @reviewer and @scribe.
