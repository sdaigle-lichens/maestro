# Report r287: 325-the-approval-guard-never-lets-a-script-reached-through-a-whole-component-with-no-slash-after-it-run-unread-whatever-turned-globstar-on.md

- Task: 325-the-approval-guard-never-lets-a-script-reached-through-a-whole-component-with-no-slash-after-it-run-unread-whatever-turned-globstar-on.md
- Written: 2026-12-17T16:19:01.002Z
- From session: containerized-workers-325

Approval request: commit stop for task 325-the-approval-guard-never-lets-a-script-reached-through-a-whole-component-with-no-slash-after-it-run-unread-whatever-turned-globstar-on.md

- Stop: commit. Commit (HEAD before committing): 5a4e148d97af20cd6521a567dcb586c83918533d (5a4e148d)
- Why: the host merge refused r286 because the worktree had 2 untracked files.
  - .claude/maestro-tasks/notes/325-host-commands.md: my scratch copy of question q056, which is kept in the epic inbox. Deleted, not committed.
  - .claude/maestro-tasks/325-the-approval-guard-never-lets-a-script-reached-through-a-whole-component-with-no-slash-after-it-run-unread-whatever-turned-globstar-on.review.md: the round-1 review brief plus the proposed-commit section. Proposed: commit it on task-325, as is done for other tasks' review files (208 are tracked; 324's and 327's came in with main).
- Proposed message: "chore: add task 325 review brief" with the Co-Authored-By trailer.
- After the commit I re-run `tested --base 0e28f7ea` on the new tip (only a bookkeeping file changes), then send a new merge request.
