# 388 — manager review (round 1): direction brief

## Goal
One sandbox-exempt call merges a Docker worker's task (set-aside, docker-merge, restore), and the .git/config.lock stop only blocks runs that actually write .git/config, after a bounded wait.

## Deviations
- The 282 up-front stop is removed and replaced by a per-run gate (`configLockGate`): it fires only for `worktree` when an upstream would be recorded, and for `merge`/`mark-merged` when they would delete a branch with a config section and no worker is recorded. `sync` and a Docker worker's merge never stop.
- guard-design has no docker-merge exclusion row; the matching row (330 bullet) lives in workers-and-landing SKILL.md and was updated there instead.

## Decisions
- Diagnosis (git 2.47.3 probe, placeholder present): stash push/pop, commit, merge --no-ff, update-ref, worktree add (no upstream) and remove all succeed. branch --track and remote add fail, and branch -d leaves stale config. docker-merge writes no .git/config, so 385/381 were stopped only by the 282 pre-check (merge is on its list).
- One step: merge-plan prints `docker-merge <task> --set-aside <path>...`. The exempt run re-derives the plan and refuses on a path mismatch or an earlier maestro-merge-<branch> stash. It stashes with hooks and fsmonitor off, merges, and always restores by stash commit id; a restore conflict keeps the named stash, uses today's wording and exits 1.
- Wait: 500 ms polls up to 10 s (`MAESTRO_CONFIG_LOCK_WAIT_MS`, capped at 60 s). The message names a running sandboxed command first and `! rm -f` last.

## Touches
maestro-task-status.cjs (configLockGate, docker-merge --set-aside, buildMergePlan split); landing-plan.ts; lib/maestro-session.cjs (rebuilt); land-the-task step 9; maestro-manager SKILL.md (pointer, size caps pass) and references/containerized-worker.md; task-queue, task-claims and maestro-architecture lines on 282; workers-and-landing 330 bullet; draft-config-lock.md closed by 388; plugin.json 0.16.147.

## Sibling impact
282's tests (landing-cleanup-282) assert the old blanket stop and will be rewritten by @test. The host needs `! pnpm refresh:runtime` for the .claude/scripts mirrors (parity).

## Questions
- Is narrowing the gate to "deletes a branch with a config section / records an upstream" the intended reading of (b)?
- Is the guard-design row in workers-and-landing acceptable, rather than adding a new row to guard-design?


# 388 — commit request (landing step 2)

Proposed commit on task-388 (current HEAD 2f20152a43dc963d5aa05d0b3a9b94cb17b8961e, the worker base):

```
fix(landing): one sandbox-exempt docker-merge with --set-aside; config.lock stop only for .git/config writers (388)

- docker-merge <task> --set-aside <path>... re-derives the merge plan, stashes the
  listed paths as maestro-merge-<branch> (hooks and fsmonitor off), merges and
  restores by stash commit id; any stash it cannot restore is named with its own
  `git -C <top> stash apply <sha>` and the run exits 1. merge-plan prints this one
  step when the docker-merge sandbox exclusion applies.
- The 282 up-front .git/config.lock stop becomes configLockGate: only worktree
  runs that record an upstream and merge/mark-merged runs that delete a branch
  with a config section stop, after a bounded wait (500 ms polls, 10 s default,
  MAESTRO_CONFIG_LOCK_WAIT_MS capped at 60 s). The message names a running
  sandboxed holder first and `! rm -f` last. sync and docker merges never stop.
- Docs: land-the-task step 9, maestro-manager pointer and containerized-worker
  reference, workers-and-landing 330 bullet, task-queue/task-claims/architecture
  282 lines; draft-config-lock.md closed by 388.
- Tests: docker-set-aside-388, config-lock-388, landing-cleanup-282 rewritten.
- plugin.json 0.16.146 -> 0.16.147; libs rebuilt; host ran refresh:runtime
  (.claude/scripts mirrors, maestro.json runtimeVersion 0.16.147).

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

Files staged by path (all task-owned; nothing else is changed in the worktree):
.claude/epics/containerized-workers/draft-config-lock.md, .claude/maestro.json (runtimeVersion only),
.claude/scripts/lib/maestro-session.cjs, .claude/scripts/maestro-task-status.cjs (host refresh mirrors),
.claude/skills/{maestro-architecture/SKILL.md, task-queue/SKILL.md, task-queue/sub-concepts/task-claims.md, workers-and-landing/SKILL.md},
apps/maestro/src/core/landing-plan.ts, apps/maestro/test/core/{landing-cleanup-282,config-lock-388,docker-set-aside-388}.test.ts,
plugins/maestro/.claude-plugin/plugin.json, plugins/maestro/scripts/lib/maestro-session.cjs, plugins/maestro/scripts/maestro-task-status.cjs,
plugins/maestro/skills/{land-the-task/SKILL.md, maestro-manager/SKILL.md, maestro-manager/references/containerized-worker.md},
scribe-output/{maestro-architecture,task-queue,workers-and-landing}.ast.json.

Checks on this tree: reviewer and reviewer-cold round 7 success; affected tests 91 passed / 1 skipped; scribe doc tests 19 passed;
parity.test.ts 44/44 after the host refresh; typecheck, lint (eslint on the script) and Prettier check clean.
Full verification left to the landing (the `tested` run of the merge turn).
Version rule: every plugins/maestro change bumps plugin.json patch; set here to 0.16.147 against the worker base, to re-check against the default branch in the merge turn.
The branch changes host-run files (.claude/scripts/**, .claude/skills/**, .claude/maestro.json, plugin source), so the merge needs the user's recorded answer (host-run-change).


# 388 — merge request (merge turn)

Task branch task-388 at ae8b1629150e1957f2e817c25e13d9c682ccae59 = task commit b3c65a2c + merge of the handed db85fca2.
- Merge conflicts were only the concept-skill `last-update` stamps (maestro-architecture, task-queue, workers-and-landing SKILL.md: took the default branch's 52354274 stamp) and their scribe-output/*.ast.json (re-extracted with code-graph extract from the resolved SKILL.md files). The task-queue table rows merged cleanly (388's maestro-task-status row + 387's no-follow-fs / worktree-footprint rows).
- Version rule: the default branch is still at plugin.json 0.16.146, so the branch's 0.16.147 is the next patch.
- Full verification: `tested` ran `pnpm verify` on ae8b1629 containing db85fca2: VERIFY PASSED, recorded GREEN (log .claude/logs/verify-20261222T012816.log).
- The host runs merge-plan and the steps it prints (docker merge: git only, no project command). The branch changes host-run files (.claude/scripts/**, .claude/skills/**, .claude/maestro.json, plugin source): needs the user's recorded answer (host-run-change).
