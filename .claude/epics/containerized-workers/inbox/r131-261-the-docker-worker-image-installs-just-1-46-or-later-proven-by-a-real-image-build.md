# Report r131: 261-the-docker-worker-image-installs-just-1-46-or-later-proven-by-a-real-image-build.md

- Task: 261-the-docker-worker-image-installs-just-1-46-or-later-proven-by-a-real-image-build.md
- Written: 2026-12-07T18:13:49.866Z
- From session: containerized-workers-261

Approval request: merge stop for 261-the-docker-worker-image-installs-just-1-46-or-later-proven-by-a-real-image-build.md, commit c882b9fa6fd8b3f79e0ca72cb9f211c485b2aa12 (task-261). Merge request: the host command is below. The done report is r130 (suite green, commit named); the real-image proof is a follow-up after merge (user rebuilds from main, then I update the pin comment to verified).

Maestro tasks: merge REFUSED — this is a containerized worker, whose view of the main checkout's git state can be stale; merge runs on the host. Nothing was run or changed.
Once the merge is approved, ask the epic manager (or the user) to run this on the host, and report the VERIFY line it prints:
  ! CLAUDE_PROJECT_DIR='/Users/samueldaigle/Documents/gits/maestro' node '/Users/samueldaigle/Documents/gits/maestro/.claude/scripts/maestro-task-status.cjs' merge '261-the-docker-worker-image-installs-just-1-46-or-later-proven-by-a-real-image-build.md'
[exit 1]
