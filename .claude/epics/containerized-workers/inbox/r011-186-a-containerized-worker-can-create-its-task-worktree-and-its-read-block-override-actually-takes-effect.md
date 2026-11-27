# Report r011: 186-a-containerized-worker-can-create-its-task-worktree-and-its-read-block-override-actually-takes-effect.md

- Task: 186-a-containerized-worker-can-create-its-task-worktree-and-its-read-block-override-actually-takes-effect.md
- Written: 2026-11-27T20:52:42.061Z
- From session: containerized-workers-186

Outcome: done, committed, not yet merged.

Commit: 27973d9 on task-186 (main has not moved, so no rebase was needed).
Verification: full suite green on 27973d9 (`just verify` exit 0, 183 test files passed; unchanged packages replayed from turbo cache).

Done:
- The container worktree step accepts the launcher's empty mount point; content, file, symlink, existing worktree and existing branch are still refused; host behaviour unchanged.
- The launcher creates the mount point as the host user and removes it on exit when still empty. The worktree is still created inside the container, because that step also moves the container session's state.
- Read block source: the mounted settings.local.json copy. A true in any scope wins, so --settings could not override it. The key is now removed from the mounted copies; --settings adds the worktree to additionalDirectories. Host settings untouched.
- maestro plugin 0.15.19, libs and mirrors refreshed, skills updated.

NOT verified on a real container: nothing ran on real Docker. The next 183 Docker trial is the live check, after the merge, `pnpm refresh:runtime`, the plugin update and an image rebuild.

Not fixed:
- The Write(apps/maestro/scripts/check-worker-verify.sh) startup warning: the rule is in the user's own settings.local.json, no Maestro code writes it, so it was left alone.
- The Read tool on unrelated outside paths may still prompt (accepted in m008); blockWritesOutsideWorkingDirectories is not lifted.

Reviewer warnings (no blockers):
- The launcher's no-op SIGHUP/SIGINT/SIGTERM listeners mean a plain kill of the launcher no longer stops it while docker runs; the signal is not forwarded.
- The empty mount point can be removed under a live container if the docker client dies while the container keeps running, or if a second launch of the same task under another name exits (status other than 125) before the first worker creates its worktree.
- A project committing the read-block key in settings.json would see that file as modified inside the container.
- No negative control was run for the new tests.

Suggested ticket changes: a follow-up for the signal handling and the mount-point removal edge cases, if the manager wants them. Empty maestro-task-176/177 folders can be removed by hand with rmdir.
