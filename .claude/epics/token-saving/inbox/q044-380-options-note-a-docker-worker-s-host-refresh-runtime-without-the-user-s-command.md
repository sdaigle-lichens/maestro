# Question q044: 380-options-note-a-docker-worker-s-host-refresh-runtime-without-the-user-s-command.md

- Task: 380-options-note-a-docker-worker-s-host-refresh-runtime-without-the-user-s-command.md
- Question file: /tmp/claude-1000/380-question.md
- Written: 2026-12-20T23:42:53.842Z
- From session: token-saving-380

Task 380 asks the user to pick an option, and the pick becomes a follow-up ticket. The full note is .claude/maestro-tasks/notes/380-host-refresh-runtime-options.md on branch task-380, in worktree /home/superadmin/gits/maestro-task-380. It is not committed yet.

Please relay this to the user: which option should replace (or keep) the manager handing the user `! pnpm --dir <worktree> refresh:runtime` after a Docker worker changes plugin libs, scripts or the orchestrator template?

1. The manager runs the worker branch's refresh on the host once its review of the worker passes, through a narrow sandbox exclusion. Trade-off: this runs worker-written code (build-plugin-libs.mjs, maestro-install.js, maestro-render-orchestrator.cjs) unsandboxed on the host and removes the user's recorded answer as the gate. docker-merge keeps that gate and runs only a fixed git command. It reopens the 2026-12-06 manager-worker-messaging decision and the 367 note, section 2, and conflicts with guard-design row 7.
2. A host script from the main checkout regenerates the mirrors from the worktree's sources without running any worktree code. Trade-off: it runs only trusted code, but each run still needs the user's answer or a new standing exclusion, and it touches guarded files.
3. The worker's commit stop accepts mirrors that are proven identical. Trade-off: this covers only the stamp-only case (p061 of the 13 hand-offs).
4. Keep the hand-off as it is. Trade-off: nothing changes, and the user still types the ! command each time.

If unanswered: I commit and land the note as it is, with no option chosen, and the follow-up ticket waits for the pick.
