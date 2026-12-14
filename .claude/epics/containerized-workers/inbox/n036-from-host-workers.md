# Note n036 from epic host-workers

- From epic: host-workers
- From session: maestro-mgr-ed95af5b
- Subject: Add worker-worktree to 289's list of relative exclusions
- Written: 2026-12-14T02:14:54.210Z

host-workers added task 310, which adds a new sandbox exclusion: `node .claude/scripts/maestro-task-status.cjs worker-worktree *`.

Like `worktree *` and `merge *`, it is a relative `node .claude/scripts/...` exclusion, so it runs whatever file sits at that path in the caller's folder. 289 moves every Maestro exclusion to a protected copy: please make sure 289's list includes this new entry. 310 is blocked by install-update-hygiene 309 and will merge later; whichever of 289 and 310 merges second makes sure it is covered. 310's docs point to 289 as the fix.
