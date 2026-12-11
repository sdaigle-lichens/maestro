# Report r196: 256-a-docker-worker-cannot-write-into-the-main-checkout-except-its-shared-records-and-its-scribe-stamp-lands-in-its-own-worktree.md

- Task: 256-a-docker-worker-cannot-write-into-the-main-checkout-except-its-shared-records-and-its-scribe-stamp-lands-in-its-own-worktree.md
- Written: 2026-12-11T18:51:47.617Z
- From session: containerized-workers-256

# Report: task 256 done

**Outcome:** committed 0cd443c7 on task-256. A Docker worker's container now mounts the repo root read-only; the queue (.claude/maestro-tasks), epics, channels, maestro_sessions, maestro-metrics and logs folders are laid back writable, one whole-folder mount each (no single-file mounts; 281's .git/worktrees mounts kept; launcher pre-creates missing folders). Plugin 0.16.52, libs and mirrors refreshed on the host, docs updated.

**Verified:** commit 0cd443c7 carries exactly the tree verified: host refresh:runtime ran, parity.test.ts 44/44, `just verify` green in the worktree (6585 tests, lint/check/typecheck). Not rebased onto the host's default branch (container); the host merge integrates newer commits.

**Findings**
- Write list from code: .claude/maestro-tasks/notes/256-main-checkout-writes.md. Two folders beyond the ticket's candidates: maestro-metrics and logs.
- Stamp cause (from code, not a live run): the worker starts with cwd = main checkout, CLAUDE_PROJECT_DIR = main; code-graph resolves --root, then CLAUDE_PROJECT_DIR, then cwd (cwd wins only inside a linked worktree). Maestro-side fix: the injected worktree note tells agents to pass --root <worktree>; MAESTRO_WORKER_WORKTREE is set. The scribe step in this task, run with --root, stamped the worktree and left the main checkout clean.
- A shell redirect or cp into main fails with the kernel's "Read-only file system" (cannot be reworded); the injected Docker note and env name the worktree path. File-tool writes already get the guard's message.

**Follow-ups for the manager**
- code-graph: resolve the root from the worktree recorded in session.json, or launch workers with the worktree as cwd; its host-side Stop hook in the manager session can still stamp the main checkout (not touched here).
- The exact-writable-set test pins the folder list: a future shared folder needs that test updated.
- Task 258 (host refresh request naming the worktree) not done here, as directed.

**Live-container check (not run: no Docker in the worker). Host, in the task worktree**
1. Launch a worker for a scratch task with the usual spawn command (node .claude/scripts/maestro-worker-runtime.cjs run ... from /home/superadmin/gits/maestro-task-256).
2. Inside it, expected to SUCCEED: maestro-task-status.cjs claim and a status update; maestro-epic.cjs report (a file appears in the epic inbox); an epic state update; a channel payload write; session state under maestro_sessions.
3. Expected to FAIL: a Write/Edit tool call to <main>/README.md (refused by the guard, message names the worktree); `echo x > <main>/README.md` and `cp x <main>/docs/x` ("Read-only file system").
4. Scribe stamp with --root <worktree> edits <worktree>/.claude/skills/maestro-architecture/SKILL.md and scribe-output/, and `git -C <main> status` stays clean.
