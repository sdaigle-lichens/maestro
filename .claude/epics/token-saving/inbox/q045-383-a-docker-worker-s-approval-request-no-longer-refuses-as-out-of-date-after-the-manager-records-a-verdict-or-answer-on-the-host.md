# Question q045: 383-a-docker-worker-s-approval-request-no-longer-refuses-as-out-of-date-after-the-manager-records-a-verdict-or-answer-on-the-host.md

- Task: 383-a-docker-worker-s-approval-request-no-longer-refuses-as-out-of-date-after-the-manager-records-a-verdict-or-answer-on-the-host.md
- Question file: /tmp/claude-1000/383-refresh-question.md
- Written: 2026-12-21T01:07:25.456Z
- From session: token-saving-383

# 383: host refresh needed before the commit stop

Task 383 changed a plugin-entries source (apps/maestro/src/core/epics.ts → plugins/maestro/scripts/lib/maestro-epic.cjs, rebuilt) and plugins/maestro/scripts/maestro-epic.cjs. The container's .claude/scripts mirrors are read-only, so per land-the-task step 5 the host must run, exactly:

! pnpm --dir /home/superadmin/gits/maestro-task-383 refresh:runtime

(never plain `pnpm refresh:runtime`, which would refresh the main checkout).

Until it runs, parity.test.ts shows 2 mirror-staleness failures (.claude/scripts/maestro-epic.cjs and .claude/scripts/lib/maestro-epic.cjs); nothing else is red.

Please relay it to the user and reply once it has run. If unanswered I wait: I will not request the commit approval before the refresh, then I re-run the parity test and the affected tests.
