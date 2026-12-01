# Docker workers notice a stale task body, a git-rewritten epic state and an in-container merge of main

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Close the limits the user accepted from task 191 (report r021). (1) A containerized worker notices any stale task file, not only one whose `## Blocked by` disagrees with the tracker: a task body changed on the host after the container started, including a `## Manager direction` section the manager added by hand, is detected, and the command refuses with the same `out of date in this container` message or the worker sees the current content. Task files are also edited outside Maestro's writers (by hand, by the manager), so say how such an edit is covered. (2) An epic's `state.json` rewritten by git (a merge, a rebase, a checkout) is re-stamped, like status.json already is after host commands, so a running stale container notices it. (3) The task's commit range in done reports excludes commits brought in by a `git merge` of a newer main inside the container, not only by a rebase. (4) Set a `testTimeout` in the maestro app's vitest config, so tests such as landing-guards-191's rebased-commit case don't fail at the 5 s default under parallel load. Includes core logic and messages in source code, tests for each case, the manager skill and orchestrator template wording if behaviour changes, rebuilt generated libs, refreshed `.claude/scripts` mirrors (the user runs `pnpm refresh:runtime`) and a plugin patch bump.

## Acceptance criteria

- [ ] A task body changed on the host after a container started, with `## Blocked by` unchanged, is refused or seen current by a containerized Maestro command; a test covers it, and the report says how hand edits are covered
- [ ] A git-rewritten epic state.json is re-stamped, so a stale container refuses it; a test covers it
- [ ] After a `git merge` of a newer main inside the container, the done report's commit range holds only the task's own commits; a test covers it
- [ ] The maestro app's vitest config sets a testTimeout above 5 s
- [ ] Full suite green; plugin.json patch bump, generated libs rebuilt, .claude/scripts mirrors refreshed

## Touched surfaces

- apps/maestro/src/core/shared-stamp.ts, landing-guards.ts, tasks.ts, epics.ts
- plugins/maestro/scripts/maestro-tasks.cjs (hand-written stamp twin), generated libs, .claude/scripts mirrors
- apps/maestro/vitest.config.ts
- plugins/maestro/skills/maestro-manager/SKILL.md, orchestrator template (if behaviour changes)
- plugins/maestro/.claude-plugin/plugin.json (version)
- parallel OK with 187 (shared: worker-runtime/epics.ts, libs, plugin.json): merge order 187 then this task, which rebases; also merges after the live-verification task

## Blocked by

- `191-a-docker-worker-can-t-move-main-can-t-act-on-stale-task-records-and-its-approvals-count-only-its-own-commits-after-a-rebase.md`

## Manager direction

Added after task 187 merged (plugin 0.15.31).

- Held until worktree-handoff-fixes' task 198 merges (both may change the orchestrator template); rebase onto main after it.
- Also fix the fail-open landing gate (187's reviewer warning): when `plugins/maestro/scripts/maestro-approval-guard.js` cannot load `lib/maestro-epic.cjs`, the `git commit` and `git merge` gate must return "ask" instead of allowing. Add a test. Same plugin patch bump as the rest of this task.
- This worker runs on the host with the sandbox on and is the trial of the claude-tools 0.9.0 "Task worktree commits" grant (the user re-runs /setup-claude-guardrails with this worker's worktree and branch names). If a commit or rebase is still blocked, report the exact path that failed; don't widen the grant.

Updated after 198 (7fa93f1, 0.15.35) and 204 (9fe049a, 0.15.36) merged.

- 198 and 204 are both on main, so start from main: no rebase is owed for them. Take the next plugin patch (0.15.37, or whatever is next when you land).
- 204 changed how you start. Your session starts inside `maestro-task-200`, which the manager created with `worker-worktree`, and that command wrote the commit grant into the worktree's `.claude/settings.local.json`. So the previous bullet's /setup-claude-guardrails re-run is no longer needed. Your orchestrator's `worktree` call must adopt this worktree and create no second one; if it doesn't, stop and report. You are the first live run of this flow: in your report, say whether `git add`, `commit` and `rebase` worked from the worktree without the user's help, and name the exact path of anything blocked.
- Test timeouts: task 206 gave four `landing-192` overflow tests (in `landing-192-r7` and `landing-192-review3`) a local 30000 ms per-test timeout as a stopgap. Your shared timeout fix should cover them: remove those per-test overrides, and confirm they pass under full-suite load.
