# Manager review brief: task 322 (round 1)

## Goal
Make the four named test files green inside a Docker worker and keep them green on the macOS host. Fix each cause where it belongs, with no loosened assertion and no container-only skip.

## Deviations
- No worker-image change, by the user's decision on r268 (option b: fix the guard instead of adding zsh).
- The 4 planted-git-289 "per-call drivers ... stops on the conflict" tests were never timing-sensitive. Turbo drops GIT_AUTHOR_*/GIT_COMMITTER_*, so a pinned run had no git identity. Fixed with the same repo-local identity as pinned-refusal-289.
- A test-only override was added to a root script (scripts/with-verify-slot.mjs), which is outside the four test files.

## Decisions
- **Guard (agreed on r268):** `shellExpand` in approval-guard.ts now refuses a word holding `**` when zsh cannot be started, instead of judging it with bash's one-level expansion. Files bash does find are still judged first, so an existing specific refusal keeps its reason. Words without `**`, and every case with zsh present, are unchanged.
- **Test seam:** a test-only export `setExpanderPaths({zsh})` (a function, not an env variable, so a session can't flip it). It simulates a machine without zsh on both platforms.
- **Test setup fixes:** `shell: "/bin/bash"` for the `$'...'` controls (Debian /bin/sh is dash); per-platform exact message for `git help --web` (Debian's git prints a different "no HTML docs" text); repo-local user.name/user.email for pinned runs; `MAESTRO_VERIFY_TEST_DOCKERENV` override for the /.dockerenv probe in verify-runs.
- **Plugin:** the guard is bundled into plugins/maestro/scripts/lib/maestro-epic.cjs. Libs rebuilt, plugin.json 0.16.96 → 0.16.97 (patch).

## Touches
- apps/maestro/src/core/approval-guard.ts (shellExpand, setExpanderPaths)
- apps/maestro/test/core/approval-guard-322-recursive-glob.test.ts (new, 12 tests)
- apps/maestro/test/core/planted-git-289.test.ts, pinned-refusal-289.test.ts, verify-runs.test.ts
- scripts/with-verify-slot.mjs
- plugins/maestro/scripts/lib/maestro-epic.cjs (generated), plugins/maestro/.claude-plugin/plugin.json

## Sibling impact
- Plugin version 0.16.97: whoever of 319/320/321 merges after this re-bumps.
- .claude/scripts/lib/maestro-epic.cjs mirror is stale until `pnpm refresh:runtime` runs on the host (parity test red until then). I'll ask once, before the commit stop.
- p050 (safeGitEnv identity) is left untouched, as directed.

## Questions
1. @backend flags a related gap it did not change: even with zsh present, bash's globstar `**` with no slash after it (e.g. a trailing `dir/**`) recurses while zsh's does not, so the guard may still under-expand that form. Is it in scope for 322 under "never allow a recursive-glob word it cannot fully expand", or a separate ticket?


## Commit stop (proposed)
Commit on branch task-322, from HEAD e604190b. Files (16):
- .claude/maestro.json
- .claude/scripts/lib/maestro-epic.cjs
- .claude/skills/guard-design/SKILL.md
- apps/maestro/.claude/skills/test-maestro/references/hook-script-tests.md
- apps/maestro/src/core/approval-guard.ts
- apps/maestro/test/core/pinned-refusal-289.test.ts
- apps/maestro/test/core/planted-git-289.test.ts
- apps/maestro/test/core/verify-runs.test.ts
- plugins/maestro/.claude-plugin/plugin.json
- plugins/maestro/scripts/lib/maestro-epic.cjs
- scribe-output/guard-design.ast.json
- scripts/with-verify-slot.mjs
- .claude/maestro-tasks/322-the-full-test-suite-is-green-inside-a-docker-worker-so-a-worker-s-tested-run-no-longer-fails-on-tests-that-pass-on-the-host.review.md
- .claude/maestro-tasks/notes/322-blocked-guard-finding.md
- .claude/maestro-tasks/notes/322-q-worktree.md
- apps/maestro/test/core/approval-guard-322-recursive-glob.test.ts

## Verified
Commit: e604190b + the working tree above (not yet committed). Run on it in the container: the four target files + the new 322 test (5 files, 509 passed, 6 skipped); the same with GIT_AUTHOR_*/GIT_COMMITTER_* unset (509 passed); the guard set (46 files, 1485 passed, 3 skipped, by @test); parity.test.ts 44/44 after the host refresh:runtime; typecheck, lint and the Prettier check clean. Full verification left to the landing (the tested run of the merge turn). The macOS host run of the four files is left to the user.

Proposed message:

```
fix(maestro): green suite inside a Docker worker; guard refuses ** it cannot fully expand

- approval-guard: with zsh missing, shellExpand refuses a word holding **
  (bash without globstar only reads one level, so bash -O globstar -c
  'bash **/run.sh' ran a nested script unjudged). Test-only seam
  setExpanderPaths; new approval-guard-322-recursive-glob test.
- planted-git-289: run $'...' controls under /bin/bash (Debian sh is
  dash); per-platform exact git help --web message; repo-local git
  identity for the per-call merge drivers (turbo strips GIT_AUTHOR_*;
  never a timing issue).
- pinned-refusal-289: repo-local git identity.
- verify-runs + with-verify-slot.mjs: test-only MAESTRO_VERIFY_TEST_DOCKERENV
  override for the /.dockerenv probe.
- docs: guard-design bypass row 34; container pitfalls in test-maestro.
- plugin 0.16.97 (re-bumped above main at the merge turn).

Task: 322-the-full-test-suite-is-green-inside-a-docker-worker-so-a-worker-s-tested-run-no-longer-fails-on-tests-that-pass-on-the-host.md

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

## Merge turn: commit stop (proposed)
Commit approval requested for task-322's current commit **61e662d4b74e9cf1430ce23336751d22030274bf** (the approved commit stop was for its parent e604190b, before committing).

Plan under this approval, as the manager handed it:
1. `git -C /Users/samueldaigle/Documents/gits/maestro-task-322 merge ca8568df8a3b68792e311c9951a94bc2ca1d0bc0`. Merge message: `Merge main (ca8568df) into task-322; plugin 0.16.99`.
2. plugin.json conflicts expected (0.16.97 here, 0.16.98 on main). It resolves to **0.16.99** in the merge commit (m072 direction). A conflict in the generated plugins/maestro/scripts/lib bundles is resolved by `just plugin-libs`; if the .claude/scripts mirror then needs `pnpm refresh:runtime`, the user runs it on the host before the tested run.
3. `maestro-task-status.cjs tested 322-the-full-test-suite-is-green-inside-a-docker-worker-so-a-worker-s-tested-run-no-longer-fails-on-tests-that-pass-on-the-host.md --base ca8568df8a3b68792e311c9951a94bc2ca1d0bc0`.
4. Merge approval requested only when tested is green.
