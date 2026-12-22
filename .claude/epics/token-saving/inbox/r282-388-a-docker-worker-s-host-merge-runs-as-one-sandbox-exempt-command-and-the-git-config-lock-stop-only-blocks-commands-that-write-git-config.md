# Report r282: 388-a-docker-worker-s-host-merge-runs-as-one-sandbox-exempt-command-and-the-git-config-lock-stop-only-blocks-commands-that-write-git-config.md

- Task: 388-a-docker-worker-s-host-merge-runs-as-one-sandbox-exempt-command-and-the-git-config-lock-stop-only-blocks-commands-that-write-git-config.md
- Written: 2026-12-22T01:16:08.145Z
- From session: token-saving-388

# 388 done report

Outcome: done. Commit b3c65a2c2b87de895190885a0a28d6693a58f626 on task-388 (commit stop approved, record at 2f20152a).

## What changed
- `docker-merge <task> --set-aside <path>...`: one sandbox-exempt call stashes the plan's differing paths as `maestro-merge-<branch>` (hooks/fsmonitor off), merges, and restores by stash commit id. It re-derives the plan and refuses mismatched paths or an earlier kept stash of that exact name. Any stash it cannot restore is named with its own `git -C <top> stash apply <sha>` and exits 1; nothing is dropped. `merge-plan` prints this as ONE step when the docker-merge exclusion applies.
- The 282 up-front .git/config.lock stop is now `configLockGate`: only `worktree` runs that would record an upstream, and `merge`/`mark-merged` runs that would delete a branch with a config section (no worker recorded), stop — after a bounded wait (500 ms polls, 10 s default, `MAESTRO_CONFIG_LOCK_WAIT_MS` capped at 60 s). The message names a running sandboxed (bwrap) holder first and `! rm -f '<lock>'` last. `sync` and a Docker merge never stop.
- Docs: land-the-task step 9; maestro-manager pointer (size caps pass) + references/containerized-worker.md; task-queue, task-claims, maestro-architecture 282 lines; draft-config-lock.md closed "DONE by task 388". guard-design has NO docker-merge row: the 330 bullet in workers-and-landing was updated instead (as directed in m044).
- plugin.json 0.16.146 -> 0.16.147 (to re-check against the default branch in the merge turn); libs rebuilt; host refresh:runtime ran (mirrors, maestro.json runtimeVersion).

## Diagnosis (evidence: git 2.47.3 probe with the placeholder .git/config.lock present)
- The Claude Code Linux sandbox creates and holds .git/config.lock while any sandboxed command runs (the manager's Monitor watch, a sandboxed stash push, sandboxed sessions).
- Succeed with it present: stash push/pop, commit, merge --no-ff, update-ref, worktree add without upstream, worktree remove/prune. Fail: branch --track, remote add; branch -d leaves a stale config section.
- docker-merge writes no .git/config (bookkeeping commit, merge, landing record; branch kept while a worker is recorded; docker worktrees use --no-track). So 385 and 381 were stopped only by the 282 pre-check.

## Runs on this tree
- reviewer + reviewer-cold round 7: success. Affected tests 91 passed / 1 skipped (docker-set-aside-388 21/21, config-lock-388 7/7, landing-cleanup-282). Scribe doc tests 19 passed. parity.test.ts 44/44 after the host refresh. typecheck, eslint, Prettier check clean.
- Full verification left to the landing (the `tested` run of the merge turn).

## Host live check (after the user runs /maestro-update to 0.16.147)
A manager in the Linux sandbox runs merge-plan for a Docker worker's task with a local change: it shows one `docker-merge <task> --set-aside <path>` step; run alone in one call, its output ends "restored the set-aside changes from stash maestro-merge-task-NNN." and nothing is stopped by .git/config.lock.

## Warnings (non-blocking)
- recordsUpstream assumes the remote is named origin; the 60 s cap is untested; stashReflogPattern escaping untested (no reachable name has a metacharacter); grep.patternType=extended edge; deliverMergeOutcome runs before the restore; sandboxHoldersOf prints other processes' command lines; no GIT_LITERAL_PATHSPECS.
- The commit printed "Unable to create .git/packed-refs.lock: Read-only file system" (container), but the commit landed and task-388 points at it.
- The branch changes host-run files (.claude/scripts/**, .claude/skills/**, .claude/maestro.json, plugin source): the merge needs the user's recorded answer (host-run-change).

## Post-mortem items
p105 (missed cold-review edge), p106 (seven review rounds on the stash lifecycle), p107 (unrouted HANDOFF label), p108 (container staleness after manager answers forced a --resume).

Merge turn: ready for it.
