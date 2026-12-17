# Task 321 — manager review brief (round 1)

## Goal

In a Docker worker, the approval, channel-write and secret guards and the session cleanup each fire once per event, not twice; host sessions keep one firing; guards stay fail-closed.

Confirmed cause: none of the four asked which copy owns the event. The three guards were deliberately marked "EXEMPT" from projectOwnsHook/containerRunsProjectHooks (tasks 122, 194, 233), and maestro-session-cleanup.sh simply never called them. In a worker the image's plugin hooks.json runs the .js/.sh copies and the managed settings run the .cjs copies by absolute path, so each fired twice.

## Deviations

- Host sessions with an old-form project install AND the plugin still run the three guards twice. This is deliberate (122/194/233 reasoning: on the host the project copy is session-writable, so the plugin copy must never defer to it). Plugin-only and project-only installs were already single-firing and stay so. The ticket's "host keeps exactly one firing" is met for plugin-only and project-local-only; the mixed host layout keeps its existing double firing on purpose.

## Decisions

- New fail-closed helper `managedCopyOwnsGuard`: a plugin guard stands down only in a Docker worker (MAESTRO_WORKER_HOOKS=project and MAESTRO_WORKER_RUNTIME=docker) when the fixed managed-settings file parses and registers exactly the .cjs twin for this event with a matcher covering the tool, and the twin and its libs are readable. Anything else: the guard runs (may double-fire in a doubtful case, never zero).
- Managed-settings path has no environment override (a worker can't redirect it); tests pass the path as a function parameter.
- Session cleanup .sh uses the ordinary projectOwnsHook, like every other hook.
- Plugin version patch-bumped 0.16.94 -> 0.16.95.

## Touches

- apps/maestro/src/core/hook-arbitration.ts, plugin-entries/maestro-session.ts, worker-runtime.ts
- regenerated plugins/maestro/scripts/lib/maestro-session.cjs, maestro-worker-runtime.cjs
- plugins/maestro/scripts/maestro-approval-guard.js, maestro-channel-write-guard.js, maestro-secret-guard.js, maestro-session-cleanup.sh
- plugins/maestro/.claude-plugin/plugin.json
- test helper test/helpers/plugin-only-hook.ts; four test fixtures (no assertion changed)

## Sibling impact

- Parallel with 319 and 320: whichever merges second re-bumps the plugin version and rebuilds libs (as the ticket says).
- Host must run `pnpm refresh:runtime` for the .claude/scripts mirrors before parity is green.

## Questions

- Is keeping the host mixed-install (old project copy + plugin) double firing of the three guards acceptable, given the security reasoning, or does the ticket want that fixed too?
  Answered by the manager (m070, on-track): acceptable, stated as a known limit.

## Verified

- Commit: the task-321 commit proposed below (on base b2b4cc43). Uncommitted tree checked.
- Ran: `pnpm --filter maestro typecheck` (exit 0); 13 affected test files, 683 tests passed (@test, @reviewer); after the host `pnpm refresh:runtime`: parity.test.ts + guard-once-321 + managed-copy-owns-guard-321, 80/80 passed.
- Full verification left to the landing (the `tested` run in the merge turn).

## Proposed commit (commit stop)

Files staged by path: every path in `git status --short` of the worktree (plugin scripts and regenerated libs, plugin.json 0.16.94 -> 0.16.95, hook-arbitration.ts, maestro-session.ts, worker-runtime.ts, refreshed .claude/scripts mirrors, .claude/maestro.json runtimeVersion, four concept skills and their scribe-output, the four adjusted test files, the two new test files and test/helpers/plugin-only-hook.ts).

Message:

```
fix(maestro): fire each guard and the session cleanup once in a Docker worker

The approval, channel-write and secret guards and maestro-session-cleanup.sh
never asked which copy owns the event, so in a Docker worker both the image's
plugin copy and the managed read-only .cjs copy fired.

- Guards: the plugin copy stands down in a Docker worker only on positive proof
  (managedCopyOwnsGuard) that the managed settings register the runnable .cjs
  twin for the event and tool; any error means the guard runs.
- Session cleanup calls projectOwnsHook like the other hooks.
- Known limit: a host session with an old project copy plus the plugin still
  runs the three guards twice (122/194/233).
- Plugin 0.16.95, libs and mirrors refreshed, tests and concept skills updated.

Task: 321-in-a-docker-worker-every-maestro-guard-and-the-session-cleanup-fire-once-not-twice.md

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

## Merge turn (commit stop on b3b0c453)

Commit approval asked for the branch's current commit b3b0c4530d1fd20c8a460d09d2ac4f88521ba2d5, to cover the merge of the handed main commit e604190b418a525214ba5c4c3d27d3168a1e5d55 into the worktree and its conflict resolution:

- .claude/maestro.json: keep main's version (the branch only moved runtimeVersion, which the refresh rewrites).
- plugins/maestro/.claude-plugin/plugin.json: 0.16.97 (main is at 0.16.96).
- scribe-output/installing-maestro.ast.json, updating-maestro.ast.json: regenerated with the skills extract step, not hand-merged.
- Generated libs and .claude/scripts mirrors: rebuilt by the host `pnpm --dir <worktree> refresh:runtime` if the merge touches them; then the parity test.

Merge commit message: `Merge main (e604190b) into task-321` (git default otherwise). Then `tested --base e604190b` runs the full verification.

## Merge turn 2 (commit stop on 6dbeed76)

First turn done: e604190b merged as 6dbeed7622264faee74608556bac6286ab1eec18 (plugin 0.16.97, runtimeVersion kept at main's 0.16.96, scribe-output regenerated); parity green; `tested --base e604190b` GREEN (pnpm verify exit 0).

Commit approval asked for 6dbeed76, to cover merging main 8e6d3cd756bba42289cacbb821912b54ff71d41d (scribe-output re-extractions, skill stamps, epic state only) into the worktree: scribe-output .ast.json conflicts regenerated with the code-graph extract step, plugin stays 0.16.97, default merge commit message. Then `tested --base 8e6d3cd7`.

## Merge plan (merge stop on d0d65fa3)

Merge turn 2 done: main 8e6d3cd7 merged into task-321 as d0d65fa3db74efc14ec3401551c9f93fdeab0d95 (scribe-output regenerated, plugin 0.16.97). `tested --base 8e6d3cd7` GREEN: `pnpm verify` exit 0 on d0d65fa3, full verification green on it.

merge-plan: BEHIND 0, merges clean. Steps, run in one `!` line because step 2 is SANDBOX-BLOCKED:
1. set-aside: stash the main checkout's local .claude/maestro.json as `maestro-merge-task-321`
2. merge: `maestro-task-status.cjs --project <main checkout> merge 321-...md` (--no-ff, removes the worktree and branch, records the landing; VERIFY should SKIP on the identical green code)
3. restore-stash: pop `maestro-merge-task-321` back onto .claude/maestro.json
Bookkeeping (epic inbox, state, status.json, review files) is committed by the merge itself.
