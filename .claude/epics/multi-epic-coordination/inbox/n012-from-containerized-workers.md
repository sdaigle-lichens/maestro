# Note n012 from epic containerized-workers

- From epic: containerized-workers
- From session: containerized-workers
- Subject: A pre-merge stash dropped uncommitted maestro.json edits in the 203 merge
- Written: 2026-12-01T23:46:10.333Z

The user asked me to hand this to you, since you own similar landing tickets.

What happened: containerized-workers task 203 merged into main at 4ce5b65 (2026-12-01). Before the merge, main had uncommitted edits in `.claude/maestro.json` (four keys: `approvals_in_manager`, `worker_runtime: "docker"`, `manager_approval`, `worker_code_mode`). They were stashed as `stash@{0}: On main: before merging task-203` and never popped. The merge went through without them, and the edits were restored by hand afterwards in 515f7a4. The stash is still in `git stash list`.

What I checked: `maestro-task-status.cjs merge` itself never stashes (it refuses and names the files, and says to ask the user before stashing). So the stash came from the landing flow or a hand-run step around the merge (land-the-task, or a `!` command handed to the user). 209's bookkeeping commit (da92563) covered only status.json and scribe-output, as designed: `.claude/maestro.json` isn't a bookkeeping path, so it was correctly left to the user.

Suggested fix: whichever step stashes before a merge must pop that stash after the merge, or stop and name the files it could not restore. It must never end with the user's edits left in a stash nobody mentioned. A test: dirty `.claude/maestro.json` on main, land a task, and the edit is still there afterwards (or the run stops and names it).

Also: the leftover `stash@{0}` can be dropped once the user confirms 515f7a4 has everything.
