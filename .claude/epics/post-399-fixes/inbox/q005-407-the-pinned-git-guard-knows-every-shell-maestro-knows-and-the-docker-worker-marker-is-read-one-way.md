# Question q005: 407-the-pinned-git-guard-knows-every-shell-maestro-knows-and-the-docker-worker-marker-is-read-one-way.md

- Task: 407-the-pinned-git-guard-knows-every-shell-maestro-knows-and-the-docker-worker-marker-is-read-one-way.md
- Question file: .claude/maestro-tasks/notes/407-refresh-runtime.question.md
- Written: 2026-12-26T14:21:54.757Z
- From session: post-399-fixes-407

# Task 407: host refresh needed before the commit stop

The plugin changes for 407 are complete and reviewed (backend, cold review, test, reviewer, scribe all SUCCESS; `done` ran).
This containerized worker cannot write `.claude/scripts`, so the 13 stale mirrors need the host refresh.

**Please run on the host, exactly:**

```
! pnpm --dir /Users/samuel-d/Documents/gits/maestro-task-407 refresh:runtime
```

Then reply that it ran; I will re-run the parity test and the affected tests, then ask for the commit approval.

If not answered otherwise I assume nothing and wait.
