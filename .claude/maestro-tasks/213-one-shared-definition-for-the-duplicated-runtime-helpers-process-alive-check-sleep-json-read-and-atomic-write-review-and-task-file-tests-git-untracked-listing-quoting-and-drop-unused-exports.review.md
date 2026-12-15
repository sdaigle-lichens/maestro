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

## Commit request

Commit on `task-213`, on top of `6b154bdd`: 62 files (57 changed, 5 new), all uncommitted in `/home/superadmin/gits/maestro-task-213`.

Proposed message:

```
refactor(maestro): share one definition of each duplicated runtime helper (213)

Add runtime-helpers.ts for the process-alive check, sleep, atomic write,
path resolution, task-file tests and shell quoting, and use it everywhere.
The approval guard has one shell walker and the write guards one resolver.
Drop five unused exports.

Behaviour changes:
- the general approval check also judges what a shell reads from stdin
- a worker lock owned by pid 1 counts as dead
- session titles work under a ~-prefixed CLAUDE_CONFIG_DIR

Plugin 0.16.82, libs and mirrors rebuilt.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

## Verified

- On the final uncommitted tree: typecheck and Prettier pass; parity, runtime-helpers and approval-guard-213 tests, 215 passed, 0 failed.
- Before the last documentation edits: @test's affected set, 100 files, 2237 passed, 0 failed; @reviewer SUCCESS, 54 files, 1452 passed, ESLint clean.
- Guard comparison with HEAD: 0 denies lost over 453,912 commands (@backend) and 78,608 general-check commands (@reviewer). The reviewer did not run the landing check side by side.
- Full verification left to the landing.

## Since the direction review

- User decision: the general approval check reads piped shell input (adds denies only).
- The reviewer's lost deny (a heredoc or here-string ending in a backslash, joined with piped text) is fixed and tested.
- Known guard gaps older than 213 are not fixed here, the first being `bash -o pipefail <file>`, whose script file is never read. A follow-up task will be proposed.
- The version must be raised above main's in the merge turn, and the libs rebuilt there.

## Commit request: merge turn

The work is committed as `6ada784a`. This approval covers one new commit on `task-213`: main's `72d10d5e` merged into the branch, with its conflicts resolved. It does not merge anything into main.

- Nine conflicting files: `.claude/maestro.json`, `worker-runtime.ts`, `plugin.json`, the plugin-libs-parity `SKILL.md` and its scribe-output json, and the maestro-epic and maestro-worker-runtime libs with their mirrors.
- `worker-runtime.ts`: keep main's changes and 213's shared helpers together.
- `plugin.json`: 0.16.84, above main's 0.16.83.
- Libs and mirrors: rebuilt, not merged by hand. The user runs `! pnpm --dir /home/superadmin/gits/maestro-task-213 refresh:runtime` before the merge commit, then the parity test is run.
- Then the full verification on the merge commit, and a separate merge approval.

## Merge request

Merge `task-213` at `6a5aee14` into main (`72d10d5e`). Full verification green on it: `pnpm verify` exited 0, recorded with `tested`.

- Merge plan: READY, 0 commits behind main, no conflicts, no local change to set aside. One step, the merge, which the sandbox blocks, so the user runs it as a `!` command.
- The merge also commits main's pending bookkeeping on its own: this epic's state, post-mortem and inbox files, `status.json`, this review file, and five files under `.claude/epics/containerized-workers/probe-289/` that are not from 213.
- The branch changes files the host runs: `.claude/scripts/lib/**`, `.claude/skills/**`, `.claude/maestro.json` and the plugin's generated libs.
- Conflict resolution: main's plugin filter (279) now reads settings through 213's shared JSON reader; plugin 0.16.84; libs and mirrors rebuilt, parity 44 of 44.
- Behaviour changes are the three in the first commit message: stdin judged by the general approval check, pid 1 dead in worker locks, session titles under a `~`-prefixed `CLAUDE_CONFIG_DIR`.
- No push.
