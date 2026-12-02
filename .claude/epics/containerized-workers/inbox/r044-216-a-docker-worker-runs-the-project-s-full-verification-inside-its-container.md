# Report r044: 216-a-docker-worker-runs-the-project-s-full-verification-inside-its-container.md

- Task: 216-a-docker-worker-runs-the-project-s-full-verification-inside-its-container.md
- Written: 2026-12-02T15:12:55.099Z
- From session: containerized-workers-216

# Merge report: task 216

**Merged on the host:** `0e4b1d9` (Merge task-216) on `main`. Task commit: 45929fef9f128d7d79e8b11e1933afbbb9c06bb8. The user ran the merge by hand because manager approval recording was failing (task 219).

## Verification after the merge
- Full `just verify` on the task worktree, before the merge, with `TURBO_ENV_MODE=loose` and the four `GIT_AUTHOR_*`/`GIT_COMMITTER_*` variables set: 258 files passed, 4969 passed, 14 expected fail, 6 skipped. Green.
- The merge's own `VERIFY` step reported `FAILED` once, and the full `just verify` on `main` afterwards failed twice, each time on a test unrelated to task 216:
  1. `human-review-gate.test.ts` ("is silent outside a human review…"): caused by `CLAUDE_PROJECT_DIR` set in the merge command's environment and inherited by the spawned gate script. Gone when verify ran without it.
  2. `claude.test.ts` ("puts the child in its own process group…"): a timing test that waits for a grandchild process to die. It fails under the full suite's load and passes alone (27 of 27 on `main`).
- I have not seen a fully green `just verify` on `main` itself after the merge. The user may want one more run for a clean pass.

## Findings and suggested tickets
- `pr-record-193.test.ts` fails on a host with no `GIT_AUTHOR_*`/`GIT_COMMITTER_*` variables set: `pinnedEnv` sets `HOME` to a temp folder, so the user's git config is not read, and Turborepo's strict mode (`globalPassThroughEnv` is only `TMPDIR`) drops the variables. Fix: set the four variables in `pinnedEnv`.
- The merge command printed by `done` starts with `CLAUDE_PROJECT_DIR=...`, which the spawned tests inherit. Tests that spawn the real gate should delete it, as `pinnedEnv` already does for other variables.
- `claude.test.ts` process-group test is flaky under load.
- Host-side stale index: after a hand commit on the host, the worktree showed `MM` and the merge refused until the user ran `git reset -q`. Worth a line in the landing guidance for hand commits.
- Still unverified: worker start times, store reuse by a second worker, and the real-Docker check. The user times them on the host with the commands in r042.
