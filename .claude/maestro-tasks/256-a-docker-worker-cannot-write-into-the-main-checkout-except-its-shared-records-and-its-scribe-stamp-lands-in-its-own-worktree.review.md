# Review brief: task 256 (manager review, round 1)

## Goal
A Docker worker cannot write into the main checkout except its shared record folders; a refused write names its worktree; the scribe stamp is routed to the worktree.

## Deviations
- Two writable folders beyond the ticket's candidates: `.claude/maestro-metrics` and `.claude/logs` (workers write them: run-metrics.ts, channel-write-log.ts).
- Stamp cause confirmed from code only (no live run): the worker's cwd and CLAUDE_PROJECT_DIR are main; code-graph resolves --root, then CLAUDE_PROJECT_DIR, then cwd. The Maestro-side fix is the injected worktree note telling agents to pass `--root <worktree>`. The plugin may not name code-graph, so it says "the skill-stamping tool".
- A shell redirect or cp fails with the kernel's "Read-only file system"; it cannot be reworded. The launcher sets MAESTRO_WORKER_WORKTREE and the injected Docker note names that path.

## Decisions
- One whole-folder writable mount per shared dir (SHARED_WRITABLE_DIRS); queue and epics folders stay writable as whole folders, per the manager direction. The launcher pre-creates missing folders so Docker does not create them root-owned.
- Follow-up for the manager (code-graph): resolve the root from the worktree recorded in session.json, or launch workers with the worktree as cwd. Host-side Stop hook stamps are not touched. Host refresh wording is task 258.

## Touches
- apps/maestro/src/core/worker-runtime.ts (workerMounts, SHARED_WRITABLE_DIRS), plugin-entries/maestro-worker-runtime.ts, plugins/maestro/scripts/maestro-worker-runtime.cjs and its generated lib, maestro-inject-agent-context.js, plugin.json 0.16.52, maestro-architecture and task-queue epics docs, notes/256-main-checkout-writes.md.

## Sibling impact
- 281's .git/worktrees mounts kept. 250 and 252 (epic inbox, post-mortem items) keep writing the epics and queue folders. 222 merges after this task.

## Questions
- None. Tests (five broken, plus new mount-list tests) are for the next step, @test, per the manager's answer to q034.

## Verified
Host refresh:runtime ran; parity test 44/44 green; `just verify` passed in the worktree on base ce66c7ba (changes uncommitted at that point).

## Proposed commit
Message:

    feat(worker): mount the main checkout read-only for a Docker worker, shared folders writable (256)

    The repo root is read-only in the container; the queue, epics, channels, maestro_sessions, maestro-metrics and logs folders are laid back writable as whole folders. The launcher sets MAESTRO_WORKER_WORKTREE and the injected note names the worktree and tells agents to pass --root <worktree> to the stamping tool. Plugin 0.16.52, libs and mirrors refreshed, tests and docs updated.

Files: the 18 changed files plus .claude/maestro-tasks/notes/256-main-checkout-writes.md (no status.json, no review files).

## Merge plan
Commit 0cd443c7 on task-256 (verified: parity 44/44, just verify green). Merge runs on the host:

    ! CLAUDE_PROJECT_DIR='/home/superadmin/gits/maestro' node '/home/superadmin/gits/maestro/.claude/scripts/maestro-task-status.cjs' merge '256-a-docker-worker-cannot-write-into-the-main-checkout-except-its-shared-records-and-its-scribe-stamp-lands-in-its-own-worktree.md'

Merge task-256 into the default branch (--no-ff); plugin version 0.16.52 may need the next patch if another plugin change landed first. 222 merges after this task.
