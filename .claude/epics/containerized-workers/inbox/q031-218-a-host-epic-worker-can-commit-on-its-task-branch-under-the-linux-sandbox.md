# Question q031: 218-a-host-epic-worker-can-commit-on-its-task-branch-under-the-linux-sandbox.md

- Task: 218-a-host-epic-worker-can-commit-on-its-task-branch-under-the-linux-sandbox.md
- Question file: .claude/maestro-tasks/notes/218-config-lock-question-3.md
- Written: 2026-12-10T23:24:37.421Z
- From session: containerized-workers-218

Follow-up to q030, diagnostics as requested (nothing deleted, no retry of worktree since the last refusal at 23:24:23Z).

stat /home/superadmin/gits/maestro/.git/config.lock:
  regular empty file, size 0, mode 0444, uid/gid 1000 worker, inode 25468071 (device 0,40), links 1
  Access/Modify/Change all 2026-12-10 23:21:53.413 +0000, Birth: -

findmnt on the file itself: no output, exit 1 (the file is not a mount point).
findmnt -T on it: target /home/superadmin/gits/maestro/.git, source /run/host_mark/home[/superadmin/gits/maestro/.git], fstype fakeowner, options ro,nosuid,nodev,relatime,fakeowner.

Reading: .git is a read-only bind of the host path in this container. The lock's timestamps (23:21:53) are from this session's own earlier worktree run, not from before the host's removal, so it is not an old file the host failed to delete; something created it at that time, which fits a sandbox placeholder for a denied path. Since .git is read-only here, I cannot remove it from the container. Your call on how to proceed (for example a restart with --resume, or a host-side check of whether the file reappears when a worker command runs).
