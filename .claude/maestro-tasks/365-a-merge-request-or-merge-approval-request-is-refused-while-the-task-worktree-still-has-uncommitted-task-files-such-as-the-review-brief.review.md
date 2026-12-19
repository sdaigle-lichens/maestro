# Direction brief — task 365 (round 1)

## Goal
Refuse a `Merge request:` report and `approval-request --stop merge` while the task-NNN worktree has uncommitted changes (naming the files, saying to commit them with the user's approval first). Commit stop unchecked.

## Deviations
- approval-request's handler is in `plugins/maestro/scripts/maestro-epic.cjs` (hand-written script), not `epics.ts` as the ticket assumed; both checks are wired there.
- docker-merge's tolerance was an inline filter written twice in `maestro-task-status.cjs` (merge checks + merge-plan): it tolerates only `?? .claude/maestro.json` and `?? .claude/`. It is now one shared function `isToleratedWorktreeStatusLine` in landing-guards.ts used by both script sites and the new check (a small refactor of docker-merge's own code, no behaviour change).

## Decisions
- New `checkTaskWorktreeCommitted` in landing-guards.ts: finds the task worktree via `git worktree list`, reads `git status --porcelain`; fails closed when either cannot be read or the task has no number. A task branch with no worktree passes (docker-merge makes no worktree check then either).
- A done report that is not a `Merge request:` is not checked (ticket names only merge requests).
- Ignored-mode worktree whose whole `.claude/` is untracked shows only `?? .claude/` — tolerated, matching docker-merge.
- guarded-files.txt: no new line needed (landing-guards.ts, maestro-epic.cjs, maestro-task-status.cjs already listed).

## Touches
- apps/maestro/src/core/landing-guards.ts
- apps/maestro/src/core/plugin-entries/maestro-epic.ts, maestro-session.ts (exports)
- plugins/maestro/scripts/maestro-epic.cjs, maestro-task-status.cjs
- plugins/maestro/scripts/lib/maestro-epic.cjs, maestro-session.cjs (rebuilt)
- plugins/maestro/.claude-plugin/plugin.json 0.16.127 → 0.16.128
- apps/maestro/test/core/merge-request-worktree-365.test.ts (new)

## Sibling impact
- Touches maestro-task-status.cjs's merge code and plugin.json: 364 (guard helpers) and 366 run in parallel; whichever merges second re-bumps and reruns refresh:runtime (per ticket).
- .claude/scripts mirrors need the host's `pnpm refresh:runtime` (parity/worktree-merge byte-identity tests fail until then).

## Questions
None.


## Proposed commit (commit stop)

Commit on task-365 (current HEAD 640912b47a72bfdf3226f2f4861eebdd88e2dbd6, base 640912b4), all 17 changed paths of `git status --short` (code, test, rebuilt libs, plugin.json 0.16.128, refreshed .claude/scripts mirrors, maestro.json runtimeVersion from the refresh, workers-and-landing skill + scribe-output):

```
fix(landing): refuse a merge request or merge approval while the task worktree is dirty (365)

A "Merge request:" report and approval-request --stop merge are refused while the
task-NNN worktree has uncommitted changes, naming the files and saying to commit
them (with the user's approval) first. The commit stop is not checked. The
tolerated lines are docker-merge's own, now one shared isToleratedWorktreeStatusLine
in landing-guards.ts. Plugin 0.16.128, libs rebuilt, mirrors refreshed.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

## Verified

After the host's refresh:runtime: parity.test.ts, worktree-merge.test.ts, merge-request-worktree-365.test.ts — 3 files, 76 passed, 0 failed. Earlier: typecheck, lint, Prettier clean; affected landing/merge/report files 871 passed (only the since-fixed mirror case failed). Full verification left to the landing (the merge turn's `tested` run). Note from the manager: the merge turn re-bumps the plugin to 0.16.129 (364 merged at 0.16.128).


## Merge turn (commit stop for 568f42df31eb10e1345d70b80e49136030862417)

Committed as 568f42df (17 files). Merge turn plan under this commit approval: `git -C /Users/samueldaigle/Documents/gits/maestro-task-365 merge 73acab2491f2e130cb7f3efd1cc7b0fe081d0c49`; on a conflict (expected: plugin.json version, generated libs/mirrors, maestro.json runtimeVersion) resolve in the worktree and commit; then bump plugin.json to 0.16.129 (main at 0.16.128 after 364) and, since that is a plugin change, ask the host for `pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-365 refresh:runtime` before `tested --base 73acab24`. Full verification left to the landing (that tested run).


## Version bump commit (commit stop for 201d437e377f9fb1e1fa46be6d85215206033dfa)

Merge of 73acab24 was clean (merge commit 201d437e; rebuilt libs byte-identical). Proposed commit on task-365: plugins/maestro/.claude-plugin/plugin.json 0.16.128 -> 0.16.129 and .claude/maestro.json runtimeVersion 0.16.129 (from the host's refresh:runtime), message:

```
chore(plugin): bump maestro to 0.16.129 for task 365 after merging main
```

Verified on the working tree: parity.test.ts, worktree-merge.test.ts, merge-request-worktree-365.test.ts 76/76 passed. Full verification left to the landing (the next tested --base 73acab24 run).


## Merge (merge stop for e6b43d3bb6ad553b347478c2d68cfab95fcd3e16)

task-365 at e6b43d3b = 568f42df (task) + merge of 73acab24 (clean) + e6b43d3b (plugin 0.16.129, runtimeVersion). Full verification green on it: `tested --base 73acab24` ran `pnpm verify` on e6b43d3b, VERIFY PASSED, recorded GREEN (log .claude/logs/verify-20261219T150323.log). The branch changes host-run files (.claude/scripts/**, .claude/skills/**, .claude/maestro.json, plugin source), so the merge needs the user's recorded answer (host-run-change). Host merge command, as printed by `merge`:

Maestro tasks: merge REFUSED — this is a containerized worker, whose view of the main checkout's git state can be stale; merge runs on the host. Nothing was run or changed.
Once the merge is approved, ask the epic manager (or the user) to run this on the host, and report the VERIFY line it prints:
  `node .claude/scripts/maestro-task-status.cjs excluded merge '365-a-merge-request-or-merge-approval-request-is-refused-while-the-task-worktree-still-has-uncommitted-task-files-such-as-the-review-brief.md'` (run in the host's main checkout '/Users/samueldaigle/Documents/gits/maestro'; it prints the exact `!` line to run)
[exit 1]
