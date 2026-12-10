# Report r177: 281-a-docker-worker-cannot-delete-or-move-another-worktree-s-git-registration.md

- Task: 281-a-docker-worker-cannot-delete-or-move-another-worktree-s-git-registration.md
- Written: 2026-12-10T16:07:45.594Z

Planning note from a to-maestro-tasks session (not a worker report; no work was done on this task yet).

- New task 281 (a Docker worker cannot delete or move another worktree's git registration) was added to this epic. It comes from a bug report: three worktree registrations under .git/worktrees disappeared while containerized workers ran, because every container mounts all of .git/worktrees writable but sees only its own worktree folder, so siblings look prunable. It is ready now.
- Task 256 was amended (add only): a new touched-surfaces line says 281 also rebuilds workerMounts. Merge 281 first; 256 rebases onto it and keeps the narrowed .git/worktrees mounts.
- Related task 282 (disk cleanup after landing: ignored build output, automatic image prune, worker-modules) was written outside any epic.
