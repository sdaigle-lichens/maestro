# Question q076: 404-the-session-log-no-longer-records-0-percent-context-when-the-last-transcript-line-is-a-synthetic-message.md

- Task: 404-the-session-log-no-longer-records-0-percent-context-when-the-last-transcript-line-is-a-synthetic-message.md
- Question file: .claude/maestro-tasks/notes/404-the-session-log-no-longer-records-0-percent-context-when-the-last-transcript-line-is-a-synthetic-message.question.md
- Written: 2026-12-26T03:20:01.260Z
- From session: token-saving-404

# 404: host refresh needed before the commit stop

Task 404's plugin change is complete and reviewed: `apps/maestro/src/core/session-usage.ts` changed, `plugins/maestro/scripts/lib/maestro-session.cjs` was rebuilt, and `plugin.json` went from 0.16.158 to 0.16.159. The container cannot write the `.claude/scripts` mirrors, so please have this run on the HOST, exactly:

    ! pnpm --dir /Users/samuel-d/Documents/gits/maestro-task-404 refresh:runtime

Then tell me it ran. I will re-run the parity test and the affected tests, then ask for the commit approval.

If this is not answered: I wait, and do not commit. The parity test's two mirror checks keep failing until the refresh runs; that is not a red suite.
