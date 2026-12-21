# Question q059: 387-the-host-s-writes-into-an-epic-s-worker-writable-folders-refuse-symbolic-links-instead-of-following-them.md

- Task: 387-the-host-s-writes-into-an-epic-s-worker-writable-folders-refuse-symbolic-links-instead-of-following-them.md
- Question file: /tmp/claude-1000/387-refresh-q.md
- Written: 2026-12-21T20:39:47.311Z
- From session: token-saving-387

# 387: host refresh needed before the commit stop

Task 387 changed plugin libs (it is a containerized worker, and its .claude/scripts mirrors are read-only), so the landing's step 5 needs the host refresh. Please have this run on the HOST, exactly as written:

! pnpm --dir /home/superadmin/gits/maestro-task-387 refresh:runtime

Then reply that it ran, with its output or exit status. I will then re-run the parity test and the affected tests, and request the commit approval.

If unanswered: I wait. Nothing is committed until the refresh has run.

Separately (not a question): my post-mortem-add calls were refused because post-mortem.json is out of date in this container. The two items are written into done report r277 under "Post-mortem notes" for you to record on the host.
