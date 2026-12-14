# Report r015: 310-a-sandboxed-manager-prepares-a-host-worker-s-worktree-itself-without-handing-git-worktree-add-to-the-user.md

- Task: 310-a-sandboxed-manager-prepares-a-host-worker-s-worktree-itself-without-handing-git-worktree-add-to-the-user.md
- Written: 2026-12-14T15:32:04.945Z
- From session: host-workers-310

Task 310 done on branch task-310 (worktree maestro-task-310), not committed yet, not merged.

## Changed
- Sandbox exclusion list gains exactly `node .claude/scripts/maestro-task-status.cjs worker-worktree *` with its why. `git worktree add` is not excluded.
- Prepare is now safe to run unsandboxed:
  - every write, copy and removal in the worktree goes through folders opened no-follow and checked through the open folder (Linux);
  - a link that prepare did not place itself is reported NOT ready, with its path named;
  - the commit grant's git paths come from the main checkout, and a re-pointed .git is refused with the `git worktree repair` hint;
  - worktree git calls run with hooks and fsmonitor off and an explicit git folder;
  - no install.
- The SANDBOX-BLOCKED message prints the same relative re-run command that `ready` prints.
- 309's hidden-user-settings check is unchanged.
- Docs:
  - manager skill step 4.0: run the command alone in the call, `!` fallback kept, /maestro-update named as the lasting fix;
  - the install skill's sandbox reference;
  - task-queue (epics, task-claims), maestro-architecture session-state and workers-and-landing;
  - guard-design gains row 8 and the fd-pinned model, with the accepted limits.
  The template does not list the exclusions, so it is unchanged.
- Plugin version 0.16.72 -> 0.16.73 in the worktree. It becomes 0.16.75 at the rebase onto main (0.16.74), with the libs rebuilt.

## Verified
- Commit: none yet (uncommitted worktree on base 51694589).
- Reviewer round 3:
  - 19 affected test files: 367 passed, 3 skipped;
  - typecheck passed;
  - lint-file clean on the 4 changed files.
- Doc-pin tests after the scribe step: 14 files, 287 passed.
- parity.test.ts waits on `! pnpm refresh:runtime` (stale mirrors, expected).
- Full verification left to the landing.
- The user's host check: not run.

## Rounds
- @test: FAIL, FAIL, PASS. The defect class was "present link at a copy path reported ready".
- @reviewer: FAIL, FAIL, SUCCESS. Round 1 found a parent-folder race; round 2 found path-based copy and remove and the worktree-root check.
- Post-mortem items recorded: p011, p012, p013, p014.

## Accepted limits (recorded in guard-design)
- macOS has no /proc, so the race is only narrowed there.
- The folders above the worktree are trusted.
- Sources in main are read by path.

## Follow-ups
- The adopt path ignores copyProjectConfig's refusal (out of scope, per the manager).
- config.worktree filter drivers.
- `git worktree add` still runs the main checkout's own hooks (out of scope).
- Relative-path caveat: the exclusion runs whatever file is at that path in the caller's folder; 289 closes it.

## For the user at landing
- Here: `! pnpm refresh:runtime`, then the parity test.
- Existing projects: run `/maestro-update`, including its `!` sandbox step, to get the new exclusion.
