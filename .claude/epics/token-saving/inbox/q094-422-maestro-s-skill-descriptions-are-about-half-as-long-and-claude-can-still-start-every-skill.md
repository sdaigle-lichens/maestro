# Question q094: 422-maestro-s-skill-descriptions-are-about-half-as-long-and-claude-can-still-start-every-skill.md

- Task: 422-maestro-s-skill-descriptions-are-about-half-as-long-and-claude-can-still-start-every-skill.md
- Question file: .claude/maestro-tasks/notes/422-refresh-runtime.question.md
- Written: 2026-12-28T14:29:01.417Z
- From session: token-saving-422

# 422: run the runtime refresh on the host before the commit request

The plugin changes are complete: the version is 0.16.175, and the cold review, test and code review steps passed. The container cannot run the refresh, because its `.claude/scripts` are read-only.

Run this on the host, exactly as written, against the task worktree (not the main checkout):
```
! pnpm --dir /Users/samuel-d/Documents/gits/maestro-task-422 refresh:runtime
```

After it runs, I rerun the parity test and the affected tests in the container, then file the commit approval request.

A note for the commit and merge approvals: this branch also changes two host-run files, `.claude/rules/plugin-publishing.md` and `.claude/skills/maestro-review-checklist/SKILL.md`, which the docs step edited. Those need the user's recorded answer.

What I would otherwise do: wait. I will not commit without the refresh.
