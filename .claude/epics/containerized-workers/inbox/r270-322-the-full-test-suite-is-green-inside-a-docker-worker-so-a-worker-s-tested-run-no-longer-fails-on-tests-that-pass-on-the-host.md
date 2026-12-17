# Report r270: 322-the-full-test-suite-is-green-inside-a-docker-worker-so-a-worker-s-tested-run-no-longer-fails-on-tests-that-pass-on-the-host.md

- Task: 322-the-full-test-suite-is-green-inside-a-docker-worker-so-a-worker-s-tested-run-no-longer-fails-on-tests-that-pass-on-the-host.md
- Written: 2026-12-17T13:19:23.821Z
- From session: containerized-workers-322

# Task 322 done report (containerized-workers-322)

**Outcome:** all 13 container-only failures fixed. Committed on task-322 as **61e662d4b74e9cf1430ce23336751d22030274bf** (on base e604190b).

## Cause and fix of each failure
| Failure | Cause | Fixed in |
| --- | --- | --- |
| approval-guard-316-round3 ×3 (recursive zsh glob) | no zsh in the container; shellExpand silently skipped the missing zsh and judged `**` with bash's one-level expansion, so `bash -O globstar -c 'bash **/run.sh'` ran a nested script unjudged (security finding r268) | **guard** (user decision r268, option b): with zsh missing, a `**` word is refused (fail closed); own test approval-guard-322-recursive-glob.test.ts; no image change |
| planted-git-289 ×4 (`$'\x67it'`, `$'\x2dc'` controls) | Debian /bin/sh is dash, which does not parse `$'...'` | test setup: `shell: "/bin/bash"` |
| planted-git-289 ×1 (`git help --web`) | Debian's git prints a different "no HTML docs" message | test: exact per-platform message |
| pinned-refusal-289 ×4 | no git identity (pinned run drops caller GIT_*; no account-name fallback in the container) | test setup: repo-local user.name/email |
| verify-runs ×1 (just verify-stats) | with-verify-slot.mjs labels every run "docker" when /.dockerenv exists | test-only MAESTRO_VERIFY_TEST_DOCKERENV override |
| planted-git-289 4 'per-call drivers ... stops on the conflict' (parallel-only) | **never timing-sensitive**: they fail in 21–34 ms whenever GIT_AUTHOR_*/GIT_COMMITTER_* are unset, which turbo does in the full run | test setup: repo-local identity |

## Run on 61e662d4 (its tree, in the container)
- The 4 target files + the 322 test: 5 files, 509 passed, 6 skipped. Same result with GIT_AUTHOR_*/GIT_COMMITTER_* unset.
- Guard set (46 files): 1485 passed, 3 skipped (@test).
- parity.test.ts: 44/44 after the host `pnpm --dir <worktree> refresh:runtime`.
- typecheck, eslint and the Prettier check clean. @reviewer: SUCCESS.
- **Full verification left to the landing** (the tested run of the merge turn).
- The macOS host run of the four files is left to the user (not run).

## For the merge turn
- Version rule: every change under plugins/ bumps plugins/maestro/.claude-plugin/plugin.json patch. The branch has 0.16.97; per the m072 direction, after merging main (0.16.98) I re-bump it above main's version.
- The branch changes host-run files (.claude/maestro.json runtimeVersion stamp, .claude/scripts/lib/maestro-epic.cjs mirror, .claude/skills/guard-design, apps/maestro/.claude/skills/test-maestro, scripts/with-verify-slot.mjs), so the merge needs the user's recorded answer (host-run-change).

## Findings
- Out of scope, as directed: the trailing `dir/**` form with zsh present (manager tracks it); safeGitEnv identity (p050).
- @reviewer warning: MAESTRO_VERIFY_TEST_DOCKERENV set outside a test could label a host run "docker"; nothing sets it.

## Post-mortem
- p052: in a Docker worker, `excluded worktree` printed a host-only `! ` line; it took a manager round trip (q051).

## Suggested ticket changes
None.
