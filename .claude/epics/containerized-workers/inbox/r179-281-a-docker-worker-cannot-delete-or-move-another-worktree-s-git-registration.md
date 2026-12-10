# Report r179: 281-a-docker-worker-cannot-delete-or-move-another-worktree-s-git-registration.md

- Task: 281-a-docker-worker-cannot-delete-or-move-another-worktree-s-git-registration.md
- Written: 2026-12-10T18:53:41.981Z
- From session: containerized-workers-281

# 281 done: a Docker worker can no longer delete or move another worktree's registration

Outcome: criteria 1, 2, 4, 5 and 6 are met and verified. Criterion 3 (live check in a real container) is OWED to the user: this container has no docker.

## Verified tree
Not committed yet (the commit follows through the landing skill after the commit approval). Verified tree: /home/superadmin/gits/maestro-task-281, branch task-281, base ecb6690f, after the user ran `pnpm --dir /home/superadmin/gits/maestro-task-281 refresh:runtime` on the host (2026-12-10).

## Full just verify result on that tree
- `just verify` (lint, check, typecheck, test) exited 0: "verify passed".
- parity.test.ts and worktree-merge.test.ts: 2 files, 61 tests, all pass (before the refresh they were the 3 expected mirror failures: parity 066, parity 087, worktree-merge 076).
- Earlier, before the refresh, the reviewer's full `just test` run took 73 minutes and showed 9 failures: the 3 expected mirror failures plus 6 load-only failures (channel-scope-gaps, epic-boundary-cli, epics-cli, install, landing-192-qa, runtime-version-and-payload; a vitest worker timed out). All 6 pass on their own rerun (369 tests across the reruns, epics-cli included). They did not recur in the final `just verify`.
- @test's full run on the final round 3 tree: 6495 passed, 14 expected fail, 6 skipped, 3 failed (the 3 mirror failures, fixed by the refresh). Covering suites: 257 passed, 1 skipped (pre-existing). typecheck and lint pass.

## Criteria status
1. Met: .git/worktrees is read-only in the agent's run container; only the worker's own .git/worktrees/<name> is writable over it. Tests cover the mount list. The agent container never gets it writable, not even on first launch: an agent-free prepare creates the worktree and the launcher refuses to start the agent if the own entry is still missing (tested).
2. Met: GIT_CONFIG_COUNT=1, GIT_CONFIG_KEY_0=gc.worktreePruneExpire, GIT_CONFIG_VALUE_0=never in the run, prepare and install args.
3. OWED (see the five host commands below).
4. Met: maestro-task-status.cjs (sync, worktree, worker-worktree) and the epic ready view report a task folder whose .git points to a missing admin dir, with nine copy-pasteable recovery commands (tested).
5. Met: host workers unchanged (tests).
6. Met: suite green after the refresh, plugin 0.16.47 to 0.16.48, libs regenerated, refresh:runtime run by the user, parity test passes, docs updated (task-queue epics.md v4.37, maestro-architecture v1.95).

Round 3 (user decision, q022): the own entry is accepted only if its folder name equals the worktree folder name AND its gitdir back-pointer resolves to the worktree's .git; an edited .git file pointing at a sibling is refused (14 new tests on real temp repos plus a launcher refusal test). Reviewer verdict: SUCCESS. Known limit: git's numeric-suffix collision name (repo-task-12 for folder repo-task-1) fails the name check, so the launcher refuses; fail-closed, judged acceptable.

## Live check owed (criterion 3), host commands for the user
1. Start a docker worker for a task with a sibling worktree registered next to it, for example: git worktree add ../maestro-task-999 -b task-999
2. In the worker's container run: git worktree prune ; git worktree remove ../maestro-task-999 ; git worktree move ../maestro-task-999 /tmp/x . All must fail, and on the host ls .git/worktrees must still list maestro-task-999.
3. In the worker's own worktree: git commit, git rebase and git reset must still work.
4. In the container: git config gc.worktreePruneExpire must print never.
5. Edit the worker worktree's .git file to point at the sibling's .git/worktrees entry and relaunch: the launcher must refuse and no agent starts.

## Post-mortem
Appended to the task file: a missing payload and an unrouted HANDOFF label, a manager redirect on the first-launch fallback, a hardening round the ticket could have named, slow full runs under load, a stale task file after late manager answers.

## Suggested ticket changes
None required.
