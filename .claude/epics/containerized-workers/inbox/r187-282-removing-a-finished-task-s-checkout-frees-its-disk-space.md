# Report r187: 282-removing-a-finished-task-s-checkout-frees-its-disk-space.md

- Task: 282-removing-a-finished-task-s-checkout-frees-its-disk-space.md
- Written: 2026-12-10T21:27:49.089Z
- From session: containerized-workers-282

Approval request: merge for task 282-removing-a-finished-task-s-checkout-frees-its-disk-space.md

Stop: merge. Commit: 0ef45cc03686e3820a0b735080168abc9baf4026 (branch task-282, worktree /home/superadmin/gits/maestro-task-282), verified green (`just verify`) on this tree. Report r186 has the details.

Merge plan: merge task-282 into the default branch on the host with --no-ff. Task 212 also edits maestro-task-status.cjs; if it lands first, rebase, run pnpm refresh:runtime and take the next patch version.

What `merge` printed in this container:
maestro-task-status: merge stopped before any git step: /home/superadmin/gits/maestro/.git/config.lock is a leftover empty, read-only file; it is most likely a sandbox placeholder left on disk. While it exists every git command that writes .git/config fails ("could not lock config file"). Nothing was changed and this command did not delete it. If no git command is running, remove it yourself:
  ! rm -f '/home/superadmin/gits/maestro/.git/config.lock'
[exit 1]
