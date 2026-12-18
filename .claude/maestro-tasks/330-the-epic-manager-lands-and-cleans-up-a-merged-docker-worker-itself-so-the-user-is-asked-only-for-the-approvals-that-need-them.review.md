# Manager review — task 330 (round 1)

## Goal
After the user's recorded merge answer, the manager merges a Docker worker in one call from its sandboxed session, closes its herdr pane and removes its worktree and branch itself. The user sees only the approvals that need them.

## Deviations
- p063's real cause differs a little from the ticket's guess. `merge-plan` and the container's `done` text pointed a Docker task at the host-only `merge`, never at `docker-merge`. The manager ran `merge` inside its sandbox, which hides the folder of recorded user answers under HOME, so the answer was never seen. (`approval-check` runs outside the sandbox, so it showed APPROVED.)
- New: sandboxed `merge` now refuses a Docker task and prints the `docker-merge` command instead, so the wrong path can't be taken silently.

## Decisions
- `merge-plan`, Docker task: `docker-merge` is printed as a plain separate step when its exclusion is in the settings, and inside the user's `!` line when it isn't. A host task keeps the `!` `merge` line, unchanged.
- `docker-merge` keeps its trust check: a host-run-change branch with no recorded answer still refuses.
- The pane id check is now w<alnum>:p<alnum>. It still refuses focused, all, a bare number, empty and malformed ids.
- New pinned exempt form: `maestro-epic.cjs --project <main> finish-worker *`. It runs git only: `worktree remove` (never forced) and `branch -d`. No teardown, no epic-state write, no commit. It refuses a worker that isn't recorded, a host worker (by the epic record or the launch record), an unreadable launch record, a task not recorded as merged, a branch that isn't merged, a dirty worktree, a worktree that isn't the task's own, and a run from a task worktree. When the normal `finish-worker` fails its cleanup, it now prints this exempt command instead of raw git.
- **PINNED_COMMANDS_MIN_VERSION is raised to 0.16.106** (plugin bumped 0.16.105 → 0.16.106, patch). Until a project updates its plugin, its pinned commands fall back to `!` lines.

## Touches
- apps/maestro/src/core/protected-plugin.ts, worker-delivery.ts, landing-plan.ts
- apps/maestro/src/core/plugin-entries/maestro-epic.ts
- plugins/maestro/scripts/maestro-task-status.cjs, maestro-epic.cjs, maestro-sandbox-allow.cjs, plus the rebuilt scripts/lib
- plugins/maestro/skills/maestro-install/references/sandbox.md, plugin.json
- Tests: finish-worker-exempt-330 (new), landing-212, worker-close-280, protected-copy-floor-319, sandbox-allow-script, protected-copy-docker-324
- Still to come in this ticket: the maestro-manager SKILL.md and workers-and-landing (scribe step)

## Sibling impact
- Every project needs the plugin update to 0.16.106 before any pinned command runs without `!` (because of the raised floor), not only the new ones.
- Other workers in the epic that are merged later get the new `merge-plan` output.

## Questions
- Is raising PINNED_COMMANDS_MIN_VERSION (it affects every pinned command until projects update) acceptable for this epic?


## Proposed commit (commit stop)

Branch task-330, parent fa490328. Staged by path: 28 files (every changed file except `.claude/settings.json`).

```
fix(maestro): the epic manager merges, closes and cleans up a merged Docker worker itself (330)

p063's cause: merge-plan and the container's done text pointed a Docker
task at the host-only merge, never at the docker-merge exclusion, so the
manager ran merge in its sandbox, where the user's recorded answers are
hidden. merge-plan now prints docker-merge (its own step when the exclusion
is set up, the user's ! line otherwise), and a sandboxed merge of a Docker
task refuses and names docker-merge. A host worker's merge is unchanged.

close-worker accepts herdr's real pane ids (wR:p3M) and still refuses
focused, all, bare numbers and malformed ids. A pinned sandbox-exempt
finish-worker form removes a merged Docker worker's worktree and deletes
its branch with -d only, never runs the worktree teardown, and refuses an
unrecorded, host or unmerged worker. PINNED_COMMANDS_MIN_VERSION 0.16.106;
plugin 0.16.106, libs rebuilt, mirrors refreshed, manager and
workers-and-landing skills updated.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

**Not committed: `.claude/settings.json`.** The host `refresh:runtime` put ~200 lines of Maestro hook registrations back into it, which task 290 (fe0405d9) removed on purpose because the plugin's hooks.json fires them. Committing it would make every hook fire twice. The likely cause is that the installed plugin (0.16.101) is older than the runtime, so the refresh didn't treat it as the protected plugin. The file is read-only in the container: the host should run `! git -C /Users/samueldaigle/Documents/gits/maestro-task-330 restore .claude/settings.json` so the worktree is clean for docker-merge and finish-worker.

## Verified (commit stop)
On the uncommitted tree (HEAD fa490328 + changes): typecheck green; 10 affected files 396 passed, 1 skipped; parity.test.ts 44/44 after the host refresh. Full verification left to the landing (the tested run in the merge turn).
