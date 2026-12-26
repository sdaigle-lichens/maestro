# Report r020: 402-the-rebase-command-checks-uncommitted-changes-first-and-never-suggests-erasing-them.md

- Task: 402-the-rebase-command-checks-uncommitted-changes-first-and-never-suggests-erasing-them.md
- Written: 2026-12-26T02:33:37.178Z
- From session: post-399-fixes-402

# 402: done report

Committed d0dce27d on task-402 (parent 9d825df8, the base), with the user's recorded approval of the commit stop. 12 files changed: the 11 files listed in 402-commit-request.md plus the new test apps/maestro/test/core/rebase-uncommitted-402.test.ts. The worktree is clean. Main is not brought in. The version is 0.16.156 now and becomes 0.16.158 at the merge turn.

The commit printed this line: "error: Unable to create '/Users/samuel-d/Documents/gits/maestro/.git/packed-refs.lock': Read-only file system". The commit itself landed: task-402 points to d0dce27d.

What was run on this exact content (after the host refresh, nothing changed since):
- parity.test.ts: 44 passed.
- rebase-uncommitted-402, landing-209, landing-212, landing-212-qa: 69 passed, 1 skipped (pre-existing).
- pnpm --filter maestro typecheck: exit 0.
- Earlier recorded steps: @test, 29 rebase test/core files, 1041 passed and 0 failed. @reviewer SUCCESS, with just check and just lint passing. Cold review SUCCESS. @scribe updated the docs.

The full verification is left to the landing. Details, the put-back defect and its fix are in 402-commit-request.md in this folder.
