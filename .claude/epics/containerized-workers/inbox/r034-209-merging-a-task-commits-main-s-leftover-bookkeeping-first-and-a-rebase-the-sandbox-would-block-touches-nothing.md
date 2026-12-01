# Report r034: 209-merging-a-task-commits-main-s-leftover-bookkeeping-first-and-a-rebase-the-sandbox-would-block-touches-nothing.md

- Task: 209-merging-a-task-commits-main-s-leftover-bookkeeping-first-and-a-rebase-the-sandbox-would-block-touches-nothing.md
- Written: 2026-12-01T21:33:59.417Z
- From session: containerized-workers-209

# Task 209 report

**Outcome:** done and committed as 8aa1a8c on task-209, rebased onto main (2483a3d). Not merged yet.

**Verified:** `just verify` green on 8aa1a8c (lint, check, typecheck, 248 test files, 4857 tests passed, 14 expected fail, 5 skipped). Parity test 44/44; libs rebuilt with no diff.

**Built:** merge commits bookkeeping first (`.claude/maestro-tasks/status.json`, `.claude/epics/**`, `scribe-output/**`, minus never_commit_paths) as `chore: bookkeeping before merging task-NNN`, soft undo only while HEAD is that commit; rebase checks writability (`fs.accessSync W_OK`, confirmed to give EPERM for `.claude/scripts` and `.claude/skills` under the macOS sandbox, OK under `apps/`) and restores the tree on a partway failure; maestro-write-tasks.cjs documented as plugin-path only; testTimeout line in test-maestro skill; plugin 0.15.39.

**Findings:**
- The rebase run in this very landing hit the bug: the main checkout's installed `maestro-task-status.cjs` is the old version (no pre-check), so git half-switched the worktree and printed "Nothing was rebased". The user restored the tree by hand. Once 209 merges and `pnpm refresh:runtime` runs on main, the new check applies.
- The rebase conflicted on task-queue `SKILL.md` (last-update stamp only) and `scribe-output/task-queue.ast.json`; main's copies were taken. The task-queue graph was not regenerated afterwards, so it may not reflect the new landing.md text.
- Untested: a bookkeeping file the branch also changes still refuses the merge (names it). After a successful merge, main's status.json is left modified by the landing record (existing behaviour). The SANDBOX-BLOCKED test needs a non-root user.

**Suggested ticket changes:** none.
