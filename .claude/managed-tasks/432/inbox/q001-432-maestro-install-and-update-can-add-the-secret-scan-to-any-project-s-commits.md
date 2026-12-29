# Question q001: 432-maestro-install-and-update-can-add-the-secret-scan-to-any-project-s-commits.md

- Task: 432-maestro-install-and-update-can-add-the-secret-scan-to-any-project-s-commits.md
- Question file: .claude/maestro-tasks/notes/432-maestro-install-and-update-can-add-the-secret-scan-to-any-project-s-commits.refresh.question.md
- Written: 2026-12-29T13:55:28.914Z
- From session: task-432

# 432: host refresh needed before the commit stop

Blocked: land-the-task step 5. The plugin changes are complete. This container must not run refresh:runtime (its .claude/scripts are read-only), so the mirrors are stale and test/core/parity.test.ts fails 2 tests.

Ask: please have the user run this on the HOST, exactly as written:

! pnpm --dir /Users/samuel-d/Documents/gits/maestro-task-432 refresh:runtime

Never plain `pnpm refresh:runtime`, which would refresh the main checkout.

After a reply that it ran, I re-run parity.test.ts and the affected tests, then file the commit approval request (approval-request --stop commit).
Unanswered: I wait. I won't commit with stale mirrors.
