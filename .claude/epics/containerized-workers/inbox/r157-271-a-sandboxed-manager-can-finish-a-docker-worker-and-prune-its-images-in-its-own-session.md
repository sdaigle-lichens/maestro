# Report r157: 271-a-sandboxed-manager-can-finish-a-docker-worker-and-prune-its-images-in-its-own-session.md

- Task: 271-a-sandboxed-manager-can-finish-a-docker-worker-and-prune-its-images-in-its-own-session.md
- Written: 2026-12-08T17:09:07.120Z
- From session: containerized-workers-271

Approval request: merge stop for 271-a-sandboxed-manager-can-finish-a-docker-worker-and-prune-its-images-in-its-own-session.md, commit 20b3df9bb3ec98a5a7ae15556a495e2c765ae5e3 (tip of task-271). Merge plan: merge task-271 into the default branch with --no-ff on the host, using the command below; the full suite was green on this commit (325/325 files, 6226 tests; report r156). Host command printed by merge:

Maestro tasks: merge REFUSED — this is a containerized worker, whose view of the main checkout's git state can be stale; merge runs on the host. Nothing was run or changed.
Once the merge is approved, ask the epic manager (or the user) to run this on the host, and report the VERIFY line it prints:
  ! CLAUDE_PROJECT_DIR='/home/superadmin/gits/maestro' node '/home/superadmin/gits/maestro/.claude/scripts/maestro-task-status.cjs' merge '271-a-sandboxed-manager-can-finish-a-docker-worker-and-prune-its-images-in-its-own-session.md'
[exit 1]
