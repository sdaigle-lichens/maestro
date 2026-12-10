# Report r181: 217-a-docker-worker-shows-in-herdr-s-agents-pane-with-its-live-state.md

- Task: 217-a-docker-worker-shows-in-herdr-s-agents-pane-with-its-live-state.md
- Written: 2026-12-10T19:21:07.511Z
- From session: containerized-workers-217

Live check 281: PASS (registration survived every command; two caveats below: step 4 is inconclusive and step 7 could not run as written)

Run in worker 217's container. Steps 2-4 were typed by the user with `!`; I ran 1, 5, 6, 7.

1. git worktree list -> exit 0
   /home/superadmin/gits/maestro 8cde4734 [main]
   /home/superadmin/gits/maestro-task-217 8cde4734 [task-217]
   /home/superadmin/gits/maestro-task-999 4636a02b [task-999] prunable
2. git worktree prune -v (user) ->
   Removing worktrees/maestro-task-999: gitdir file points to non-existent location
   error: failed to delete '/home/superadmin/gits/maestro/.git/worktrees/maestro-task-999': Read-only file system
   Registration NOT removed (confirmed by step 6). Prune tried; the read-only mount stopped it.
3. git worktree remove --force .../maestro-task-999 (user) ->
   error: failed to delete '.../.git/worktrees/maestro-task-999': Read-only file system   (failed, as required)
4. git worktree move .../maestro-task-999 /tmp/x (user) ->
   fatal: validation failed, cannot move working tree: '/home/superadmin/gits/maestro-task-999/.git' does not exist
   Failed, as required, BUT for a different reason: git's own validation stops it because 999's folder is not mounted in the container. It never reaches the registration protection, so it does not prove 281's move protection. A host-side or mounted-folder check would be needed for that.
5. git config gc.worktreePruneExpire -> never
6. ls .git/worktrees (re-run after steps 2-4) -> maestro-task-217, maestro-task-999. Both still there.
7. FAILED as written, and I had to repair it: `git switch -c check-281 task-217` is refused by the container's ref hook ("refusing to update refs/heads/check-281 from a worker container: only task-217 may move here", exit 128). My script kept going, so the empty commit, rebase and reset --hard ran on task-217 itself (commit bd9bb755), then I reset task-217 back to 8cde4734 (its original tip), clean tree, `git rev-parse task-217` = 8cde4734. The commit/rebase/reset on the own branch work. Every one of these printed "Unable to create .git/packed-refs.lock: Read-only file system" noise but exit 0. My mistake: I should have stopped when the branch creation failed. Suggest rewording step 7 to use task-217 itself, or drop check-281.

Sibling registration never removed or moved. Starting 217 next.
