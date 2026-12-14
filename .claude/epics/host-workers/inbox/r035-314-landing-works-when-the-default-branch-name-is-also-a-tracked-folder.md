# Report r035: 314-landing-works-when-the-default-branch-name-is-also-a-tracked-folder.md

- Task: 314-landing-works-when-the-default-branch-name-is-also-a-tracked-folder.md
- Written: 2026-12-14T21:34:28.092Z
- From session: host-workers-314

# Task 314 — done report

**Outcome:** done. Landing works when the default branch name is also a tracked folder (`dev` + `dev/`), and when a top-level file named `HEAD` is tracked.

**Commit:** 64f699818b00 on task-314 (rebased onto main 20bac77f; was cab8c8b8 before the rebase).

**Run on it:** `pnpm verify` (verify_command) via `maestro-task-status.cjs tested --base 20bac77f`: exit 0, VERIFY PASSED, recorded GREEN. Log: .claude/logs/verify-20261214T213413.log. Also parity + regression + worktree-merge tests: 68 passed. **Full verification green on it.**

## Calls changed (end revisions with `--` or unambiguous ref form)

- landing-guards.ts: `pathsChangedBetween` (diff from to); `dirtyTrackedPaths`, `bookkeepingChanges`, `locallyModifiedPaths` (diff HEAD); `overwrittenByMerge` (diff HEAD...branch); `namesTask` (log -1 <sha>)
- landing.ts: `snapshotCheckout` (diff HEAD — caught in review); `undoAutoCommit` (reset --soft <sha>)
- landing-plan.ts: `behindReport` (rev-list --count a..b)
- rebase-guard.ts: `restoreAfterFailedRebase` (reset --hard <sha>)
- maestro-task-status.cjs: `codeMovedBetween` diff; `trustPlanFor` diff; `trustPlanFor` branch tip now `rev-parse --verify --quiet <branch>^{commit}`

## Judged already safe

- merge, rebase, merge-base, merge-tree, worktree add, branch -d/-D, update-ref: take no paths
- switch / checkout <branch> alone: no ambiguity check; `switch --` would mean a path
- rev-parse --verify <x>, rev-parse HEAD / --abbrev-ref / --show-* / --git-path: never read as paths
- show <rev>:<path>, show :n:<path>, cat-file -e <rev>:<path>: rev:path form is unambiguous
- ls-tree -r <branch>: first argument is always a tree
- diffNames calls with no revision or --cached; symbolic-ref, for-each-ref, status, ls-files, etc.: no revision
- Calls that already ended with `--`: reflog show / rev-list --not in landing-guards.ts, epic-boundary.ts diffs, `diff --quiet HEAD -- spec` and the --diff-filter=U / --cached diffs in maestro-task-status.cjs
- Hand-written plugin scripts (maestro-epic, maestro-advance-branch, maestro-worker-runtime, maestro-install, approval/review gates): only rev-parse --verify, merge-base, symbolic-ref, worktree, branch -d, update-ref, config

## Tests

New apps/maestro/test/core/landing-dev-branch-314.test.ts (real fixture repos, installed scripts). Fails before the fix on: merge-plan→rebase→merge flow, switch-back, HEAD-file merge, snapshotCheckout. mark-merged and worker-worktree cases pass on the old code too (coverage only).

Not driven by any test: docker-worker `trustPlanFor`/`codeMovedBetween`, `undoAutoCommit`, `restoreAfterFailedRebase` (trivial `--` additions).

## Other

- Plugin 0.16.79 → 0.16.80; libs rebuilt; .claude/scripts mirrors refreshed by the user; parity green.
- Scope widening accepted in m007: `git diff HEAD` (tracked file named HEAD).
- Rebase onto main conflicted only in workers-and-landing SKILL.md stamp and its ast.json; resolved per the user's choice (main's stamp, re-extracted ast.json).
- Post-mortem: p027 (missed snapshotCheckout call, one fix loop), p028 (leftover .git/config.lock blocked worktree setup).
- Sibling: task 289 shares plugin version, libs and maestro-task-status.cjs — whoever merges second rebases, rebuilds and re-bumps. 315 merges after this.
