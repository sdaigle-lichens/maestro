# Question q040: 356-the-installed-maestro-plugin-record-chosen-for-a-project-or-its-worktree-is-the-one-that-applies-to-it-and-the-code-and-its-comment-agree.md

- Task: 356-the-installed-maestro-plugin-record-chosen-for-a-project-or-its-worktree-is-the-one-that-applies-to-it-and-the-code-and-its-comment-agree.md
- Question file: /tmp/claude-501/356-refresh-question.md
- Written: 2026-12-19T19:48:32.470Z
- From session: token-saving-356

# 356: please run pnpm refresh:runtime on the host for this worktree

Task 356 changed plugin code: `protected-plugin.ts` and `hook-delivery.ts` (both feed the plugin-entries graph), plugin.json went from 0.16.138 to 0.16.139, and `maestro-epic.cjs` and `maestro-skill-availability.cjs` were regenerated. The `.claude/scripts` mirrors in this worktree are read-only in the container, so they are still stale.

**What I need:** the user runs this one command on the HOST:

    ! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-356 refresh:runtime

Plain `pnpm refresh:runtime` would refresh the main checkout instead, so keep the `--dir`.

**Then:** please tell me it has run. I'll rerun the parity test and the affected tests, then send the commit approval request with the green result. Nothing is committed yet.

**If this isn't done:** I can't commit, because the parity test fails on the two stale mirrors: `.claude/scripts/lib/maestro-epic.cjs` and `maestro-skill-availability.cjs`. Nothing else fails: the 6 affected test files pass (115 tests), and so do the type check and lint.

**For the merge later:** this branch also changes `.claude/skills/installing-maestro` and `.claude/skills/updating-maestro`, and after the refresh it will change `.claude/scripts/lib` too. Those are files the host itself runs, so the merge will need the user's recorded answer (`host-run-change`).
