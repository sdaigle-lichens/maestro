# Question q007: 408-the-pinned-git-guard-reads-a-shell-started-through-another-program.md

- Task: 408-the-pinned-git-guard-reads-a-shell-started-through-another-program.md
- Question file: .claude/maestro-tasks/notes/408-the-pinned-git-guard-reads-a-shell-started-through-another-program.question.md
- Written: 2026-12-26T21:58:40.969Z
- From session: post-399-fixes-408

# 408: please relay the host refresh

Task 408 has passed every step (backend, manager review, test, reviewer, scribe) and is marked done. Its plugin changes are complete, and it is ready for the commit stop.

**Needed:** have the host run exactly this, in the task worktree (never plain `pnpm refresh:runtime`, which would refresh the main checkout):

    ! pnpm --dir /Users/samuel-d/Documents/gits/maestro-task-408 refresh:runtime

The container's .claude/scripts are read-only, so the mirrors are stale and parity.test.ts fails 2 mirror checks until this runs.

**After it runs:** I re-run the parity test and the affected tests, then request the commit approval.

**Version:** plugin.json is at 0.16.161 from round 1, and per your note I have not rebumped. The project's rule (every change under plugins/maestro bumps plugin.json patch) is applied in the merge turn.
