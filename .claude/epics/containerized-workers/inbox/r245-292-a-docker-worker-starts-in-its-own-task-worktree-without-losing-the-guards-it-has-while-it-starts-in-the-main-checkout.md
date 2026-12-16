# Report r245: 292-a-docker-worker-starts-in-its-own-task-worktree-without-losing-the-guards-it-has-while-it-starts-in-the-main-checkout.md

- Task: 292-a-docker-worker-starts-in-its-own-task-worktree-without-losing-the-guards-it-has-while-it-starts-in-the-main-checkout.md
- Written: 2026-12-16T21:18:28.012Z
- From session: containerized-workers-292

# Task 292: merge turn, full suite RED (recorded red for 07d77b78 containing 5861f6ca)

`tested --base 5861f6ca` ran `pnpm verify`: 20 failed | 9207 passed, in 5 files (log: .claude/logs/verify-20261216T211749.log). The merge of 5861f6ca was "Already up to date", so nothing was merged or conflicted.

I re-ran the five failing files on a clean copy of the base commit 5861f6ca (git archive, same container): 16 fail there, with the same test names.

| File | Failing on 07d77b78 | Failing on base 5861f6ca |
| --- | --- | --- |
| landing-212.test.ts (the known identity failures, task 318) | 3 | 3 |
| approval-guard-316-round3.test.ts (recursive zsh glob) | 3 | 3 |
| pinned-refusal-289.test.ts | 4 | 4 |
| planted-git-289.test.ts (`$'\x67it'`, `$'\x2dc'`, `git help --web` controls) | 5 | 5 |
| verify-runs.test.ts (just verify-stats) | 1 | 1 |
| planted-git-289.test.ts "per-call drivers: a pinned merge ... stops on the conflict" (4 forms) | 4 | 0 |

The last row fails only in the full parallel run (102 s): run alone, planted-git-289 on 07d77b78 fails the same 5 tests as the base and passes the 4 merge-driver ones, so they look timing-flaky under load. 292 touches no git, merge or guard code those tests exercise.

So 16 of the 20 failures are pre-existing on the base (3 of them the known landing-212 ones), 4 are load flakes. I did not change or weaken any test. Per the failure table: a rerun once is what I'd ask for; the merge approval waits for a green record. The other 13 pre-existing failures probably need their own ticket (container environment: zsh, git version, git identity): your call.
