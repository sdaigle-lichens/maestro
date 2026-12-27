# Question q086: 413-a-manager-started-with-the-channel-flag-skips-the-doorbell-test.md

- Task: 413-a-manager-started-with-the-channel-flag-skips-the-doorbell-test.md
- Question file: .claude/maestro-tasks/notes/413-a-manager-started-with-the-channel-flag-skips-the-doorbell-test.question.md
- Written: 2026-12-27T12:05:37.824Z
- From session: token-saving-413

# 413: please have the host run the runtime refresh in this task's worktree

Task 413's plugin changes are complete and reviewed: the channel server, the manager skill, the `watch` end line in epics.ts, the regenerated `plugins/maestro/scripts/lib/maestro-epic.cjs`, and plugin.json bumped to 0.16.165. This container's `.claude/scripts` are read-only, so the mirror refresh has to run on the host.

**Needed:** please relay this exact command to the user, to run on the host:

    ! pnpm --dir /Users/samuel-d/Documents/gits/maestro-task-413 refresh:runtime

Do not use a plain `pnpm refresh:runtime`: it would refresh the main checkout instead of this worktree.

**Why:** `parity.test.ts` has 2 failures, and both name only the stale `.claude/scripts/lib/maestro-epic.cjs` mirror. The reviewer confirmed this, and the refresh fixes it.

**After the reply:** I re-run the parity test and the affected tests, then send the commit approval request.

**If unanswered:** I commit without the refreshed mirror and report the parity test as left to the host refresh. I would rather not do that, because the mirror belongs in the same commit.
