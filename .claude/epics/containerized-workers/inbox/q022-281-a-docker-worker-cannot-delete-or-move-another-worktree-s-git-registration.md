# Question q022: 281-a-docker-worker-cannot-delete-or-move-another-worktree-s-git-registration.md

- Task: 281-a-docker-worker-cannot-delete-or-move-another-worktree-s-git-registration.md
- Question file: .claude/maestro-tasks/notes/281-q-refresh-runtime.md
- Written: 2026-12-10T18:14:36.148Z
- From session: containerized-workers-281

# 281: please relay a host command (refresh:runtime), then a decision

All steps of the success path are done in /home/superadmin/gits/maestro-task-281 except the host-only ones. Per decision 258, before the commit stop I need the user to run, on the host:

! pnpm --dir /home/superadmin/gits/maestro-task-281 refresh:runtime

I then re-run the parity tests (parity.test.ts, worktree-merge.test.ts) and the full verification, and send the commit request with a green result.

Also owed (criterion 3, live container check): host commands for the user, to follow in my done report.

Reviewer warning (non-blocking, for your decision): worktreeAdminDir reads the gitdir line from the worktree's .git file, which the agent can edit; a hostile agent could point it at a sibling's .git/worktrees/<other> so the NEXT launch mounts that sibling writable. Hardening: require the admin dir's basename to equal the worker's worktree name, or its gitdir file to point back to the worktree path. Do you want that fixed in this task (one more @backend/@test round) or queued as a follow-up ticket? I will assume follow-up unless told otherwise.
