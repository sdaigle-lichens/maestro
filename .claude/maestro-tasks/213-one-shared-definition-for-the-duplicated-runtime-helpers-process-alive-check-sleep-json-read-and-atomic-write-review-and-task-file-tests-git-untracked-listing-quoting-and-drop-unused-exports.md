# One shared definition for the duplicated runtime helpers (process-alive check, sleep, JSON read and atomic write, review and task file tests, git untracked listing, quoting) and drop unused exports

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Builds on multi-epic-coordination task 211, which already folded part of an earlier scout's duplicates (writeAtomic, realPathOrResolved, seed successChain/conditionEdger, TASKS_SUBDIR): read its diff first and reuse those helpers, never add a second copy. The containerized-workers epic-end refactor scout found helpers copied across the core modules, and one copy pair that behaves differently. Give each one a single shared definition and make every caller import it, with no change in behaviour except where named below.

1. isProcessAlive: worker-lock.ts rejects pid <= 0 (pid 1 counts as alive) while session-heartbeat.ts rejects pid <= 1. Pick one rule (check what each caller needs; pid 1 is init/launchd and is never a Maestro session or worker), share one definition, and add a test that pins the chosen rule for pid 0, 1 and a live pid.
2. sleepSync (Atomics.wait): one copy, used by worker-lock.ts, epics.ts and run-metrics.ts.
3. Read-JSON-or-null: reuse config.ts readJsonSafe from manager-approval.ts, worker-runtime.ts and the other local readJson variants that do the same thing (detect, skill-availability, session-runtime, marketplaces: check each is really equivalent before replacing).
4. Atomic JSON write: task 211 adds a shared writeAtomic; make manager-approval.ts writeJson and shared-stamp.ts writeStamped use it too if 211 left them out.
5. Review-file test: tasks.ts and shared-stamp.ts inline the review-file regex; use the existing REVIEW_FILE_PATTERN / isReviewFile. The "## Acceptance criteria" task-file test is also in both; move it to one fs-only module both import (shared-stamp cannot import tasks.ts without a cycle).
6. Git untracked listing (ls-files --others --exclude-standard --full-name -z): one exported helper used by landing-guards.ts (twice) and rebase-guard.ts. Same for the shell quote and literal helpers (rebase-guard, landing-guards, landing.ts) (211 skipped shellQuote on purpose, so it is this task's), any realpath-or-resolve closure that 211's realPathOrResolved did not already replace, and the project-prefix normalisation repeated in landing-guards isMaestroStatePath and isBookkeepingPath.
7. mainCheckoutRoot exists twice with different methods (install.ts spawns git rev-parse --git-common-dir; worktree.ts reads the .git file). Keep one, or if they must differ, rename one and say why in a comment.
8. worktree-adoption.ts rebuilds the claim path by hand; use claims.ts claimPathFor.
9. Drop the export keyword from symbols nothing else imports: workerLauncherPath, runWorkerLauncher (worker-launcher.ts), channelWriteAbsoluteRule, channelLocalAllowRule, LEGACY_CHANNEL_WRITE_ALLOW_RULE (install.ts). Recheck with a search first.

Every shared helper must live in a module that imports only node fs/path/child_process (no node:sqlite), because the plugin's generated libs bundle these modules. Then rebuild the plugin libs, bump the maestro plugin patch version, and the user runs pnpm refresh:runtime so the .claude/scripts mirrors and the parity test agree. Out of scope: the ipc.ts handler helpers, the seed.ts chain helper, and switching rebase-guard from git status --porcelain to diff --name-only.

## Acceptance criteria

- [ ] isProcessAlive has one definition and one documented rule for pid 0 and pid 1, pinned by a test; worker-lock and session-heartbeat both use it
- [ ] sleepSync, read-JSON-or-null, the review-file test, the task-file test, the untracked listing and the quote/literal helpers each have one definition, the atomic-write and realpath-or-resolve callers all use 211's helpers, and a search finds no remaining copy
- [ ] mainCheckoutRoot has one definition, or two differently named ones with a comment explaining the difference
- [ ] worktree-adoption.ts reads claims through claimPathFor
- [ ] The five unused exports are no longer exported
- [ ] No shared helper module imports node:sqlite; the generated plugin libs are rebuilt and the parity test passes after pnpm refresh:runtime
- [ ] plugins/maestro plugin.json patch version bumped
- [ ] just verify passes

## Touched surfaces

- apps/maestro/src/core/{worker-lock,session-heartbeat,epics,run-metrics,config,manager-approval,worker-runtime,install,uninstall,shared-stamp,tasks,human-review-gate,landing-guards,landing,rebase-guard,hook-arbitration,worktree,worktree-adoption,claims,worker-launcher}.ts
- new shared fs-only helper module(s) under apps/maestro/src/core (owner: this task)
- plugins/maestro/scripts/lib/*.cjs (generated)
- plugins/maestro/.claude-plugin/plugin.json (version)
- .claude/scripts mirrors (pnpm refresh:runtime)
- overlaps multi-epic-coordination 211 (shared helpers, libs, plugin.json) and 212 (maestro-task-status, libs, plugin.json): blocked by both

## Blocked by

- `211-fix-the-dev-stub-install-s-drifted-hook-list-and-fold-the-epic-end-refactor-scout-duplicates-into-shared-helpers.md`
- `212-landing-a-task-asks-for-one-merge-approval-and-at-most-one-command-with-the-merge-sequence-owned-by-the-land-the-task-skill.md`
