# Task 213 — direction brief (round 1)

## Goal

One shared definition for each duplicated runtime helper (items 1–16 incl. Manager direction 12–16), one shell walker for the approval guard, one resolver for the two write guards, five unused exports dropped, libs rebuilt, plugin patch bump. No guard verdict changes.

## Deviations

- **isProcessAlive rule = pid <= 1 is dead (plus non-integer); EPERM counts as alive.** Behaviour change for worker-lock only: a lock owner with pid 1 now counts as dead (was pid <= 0). Rationale: pid 1 is init on the host and docker-init (`--init`) in containers — never a Maestro session or worker; an orphan reparented to pid 1 is dead.
- Install's atomic temp name changes from `.tmp-<pid>` to `<file>.<pid>.tmp` (it now uses 211's writeAtomic).
- Read-JSON: three variants deliberately kept because they are not equivalent: detect.ts `readJson` (objects only), skill-availability `readJsonChecked`, handoff-channels `readJsonObject`. session-runtime keeps `readJson` as an alias of readJsonSafe (bundle export).
- landing-guards' REVIEW_BRIEF regex kept separate from isReviewFile (requires a non-empty name, path-anchored: a different rule).
- worker-lock and session-heartbeat re-export isProcessAlive so the bundles' export surface is unchanged.
- The ticket's new tests were proven in a scratch file by @backend, then left to @test to write for real.

## Decisions

- New fs-only module `apps/maestro/src/core/runtime-helpers.ts` (imports only node fs/path): isProcessAlive, sleepSync, writeAtomic, realPathOrResolved (moved from hook-arbitration), realResolve, gitdirOf, taskStem, hasAcceptanceCriteria, shellQuoteAlways, shellQuoteIfNeeded.
- Quote helpers named `shellQuoteIfNeeded` (bare-when-safe) and `shellQuoteAlways` (always-quote, ex worker-runtime `shellQuote` and worktree `shq`).
- worktree.ts `mainCheckoutRoot` kept; install.ts copy renamed private `realMainCheckoutRoot` with a comment (resolves symlinks for the `//` sandbox rule).
- Approval guard: one walker `shellRuns(text, walk, depth)` with two settings objects (JUDGE_WALK, LANDING_WALK); judgeShell's recorder short-circuit and first-hit order preserved.
- `untrackedFiles(git, cwd, extra)` exported from landing-guards.

## Touches

runtime-helpers.ts (new); worker-lock, session-heartbeat, epics, run-metrics, config, manager-approval, worker-runtime, install, shared-stamp, tasks, landing-guards, landing, landing-user-files, landing-plan, rebase-guard, hook-arbitration, worktree, worktree-adoption, worker-launcher, approval-guard, channel-write-guard, worktree-write-guard, skill-availability, marketplaces, session-runtime, gate-project, session-log, worktree-list, worker-delivery, manager-channels, merge-trust, session-title; plugins/maestro/scripts/lib/*.cjs (regenerated); plugins/maestro plugin.json 0.16.81 → 0.16.82.

## Sibling impact

Version and libs overlap every open plugin task (whoever merges second rebuilds and takes the next patch). Helpers moved out of hook-arbitration/worker-runtime may conflict textually with open tasks editing those files. `.claude/scripts` mirrors still need `pnpm refresh:runtime` (user step, later).

## Questions

- Is the pid 1 rule (dead everywhere, incl. worker-lock) the direction you want?
