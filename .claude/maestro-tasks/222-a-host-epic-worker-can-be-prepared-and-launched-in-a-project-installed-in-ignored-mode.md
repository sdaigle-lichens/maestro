# A host epic worker can be prepared and launched in a project installed in ignored mode

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

In a project installed with `--ignore-mode ignored` (the installer puts `/.claude/` in `.git/info/exclude`; its JSON reports `ignoreMode: "ignored"`), the host-worker prepare step that `maestro-epic.cjs ready` prints (`maestro-task-status.cjs worker-worktree '<task>.md'`) refuses every task: `worker worktree for "<task>.md" REFUSED — .claude/maestro-tasks/<task>.md is not committed on dev, so a worktree started from it would not contain the task file. Nothing was created. Commit the task file on dev first, then run this again.` An ignored task file can never be committed, so no task in any epic of such a project can be spawned the 0.16.5 way. Reported by the walking-skeleton manager from the project acces-portail-email (runtime and plugin 0.16.5); repro: `ready walking-skeleton` lists a [spawn] task, step 1 (prepare) is refused, `git check-ignore -v` on the task file shows `.git/info/exclude:11:/.claude/`. Their workaround was the pre-0.16.5 launch from the main checkout (`claude -n '<name>' --model 'sonnet' '/maestro .claude/maestro-tasks/<task>.md'`); that the 0.16.5 orchestrator accepts that path is now reported working by the walking-skeleton manager (worker walking-skeleton-024 started from the main checkout, claimed its task, created its own worktree and branch task-024, and reached its manager review step; its commit, rebase and merge steps in ignored mode are not yet confirmed). Treat it as a reported data point and re-verify it in this task.

When done, in ignored mode a host worker is prepared and launched with no commit of the task file and no hand step by the user, and the launch commands `ready` prints are ones that actually work. The crux: in ignored mode the new worktree has no root `.claude/` at all. A session launched from that worktree gets no hooks, no orchestrator skill and no scripts; a session launched from the main checkout works (the data point above) but does not load the commit grant in the worktree's `settings.local.json`, which is the problem task 204 fixed for tracked mode. Direction: extend task 163's `provisionExcludedDirs` (worktree-footprint.ts, which today copies only git-excluded NESTED `.claude` directories into a new worktree) so that in ignored mode the prepare step also copies the root `.claude` runtime files the session loads (scripts, skills, agents, settings.json, hooks, maestro.json, handoffs and the like) into the worktree. Never copy the records: `status.json`, claims, task files' status, epic state, channels and maestro_sessions are always read from the main checkout (task-queue skill: the queue always resolves to the main checkout), and a second copy would diverge. Confirm first which of the runtime's paths already resolve to the main checkout from a worktree (the task file, the channels, the epic commands) and list what must be copied versus resolved; also confirm that a copied runtime does not go stale in a way the parity or staleness checks would misreport. If this direction turns out unworkable, stop and report to the manager before choosing another. Tracked mode must not change: an uncommitted task file is still refused there. The commit grant the prepare step writes into the worktree's own gitignored settings.local.json stays idempotent. Also check the Docker path (`maestro-worker-runtime.cjs run`, which makes its own worktree and mounts the repo) in ignored mode and fix it if it hits the same refusal. The change is in published plugin code (the task-status script, likely generated from its TypeScript source), so it includes tests for both modes, a plugin version bump, regenerated libs and their mirrors, and the docs that describe the prepare step, including messages in source code.

## Acceptance criteria

- [ ] The cause is confirmed (the committed-on-default-branch check in the prepare step, with the task file excluded by `.git/info/exclude`) before the fix is chosen, and what a worker needs from an ignored `.claude/` in its worktree is listed
- [ ] In a project installed with `--ignore-mode ignored`, `maestro-epic.cjs ready` prints a host launch sequence that works end to end: the worker starts, claims its task, runs in its own task worktree, and can read its task file and the epic and status records, with no commit of the task file
- [ ] The launch path chosen is verified against the orchestrator's claim and worktree-adoption logic, not assumed
- [ ] No queue or epic record (status.json, claims, epic state, channels, session state) is copied into the worktree; the worker reads and writes them in the main checkout as in tracked mode
- [ ] In a tracked-mode project an uncommitted task file is still refused with the same message, and a committed one works exactly as before
- [ ] The Docker worker launch is checked in ignored mode and works, or the cause and the fix are named
- [ ] Re-running the prepare step stays idempotent and keeps existing local settings and the commit grant
- [ ] Tests cover both modes (ignored and tracked) for the prepare step and the launch commands `ready` prints; the full suite is green
- [ ] The plugin version is bumped (patch), libs are regenerated, `pnpm refresh:runtime` mirrors are current, the parity test passes, and the docs describing the prepare step (maestro-manager skill, task-queue skill) are updated

## Touched surfaces

- plugins/maestro/scripts/maestro-task-status.cjs and its source apps/maestro/src/core/plugin-entries/* (worker-worktree prepare path, `ready` launch commands)
- apps/maestro/src/core/worktree-footprint.ts (`provisionExcludedDirs`, task 163)
- plugins/maestro/scripts/maestro-worker-runtime.cjs (Docker launch, check only)
- plugins/maestro/.claude-plugin/plugin.json (version, patch bump)
- plugins/maestro/scripts/lib/*.cjs and .claude/scripts mirrors (generated, shared)
- plugins/maestro/skills/maestro-manager/SKILL.md and the task-queue skill (docs)
- Overlap with task 218, which edits the same prepare path (the commit grant): parallel OK, merge order 218 then this task, this task rebases and rebuilds the libs; whoever merges bumps the version

## Manager direction

- 2026-12-07: task 244 (merged to main as aba0cac) now copies an ignored task file and git-excluded `.claude` content into a new worker worktree. Rebase on it, and narrow this task to what 244 left open. Its worker reported these follow-ups: (1) worker-worktree in ignored mode copies an absolute symlink that points into the main checkout as it is, so a worker's edits through it reach main; it must not. (2) The "NOT copied" warning for a dangling copied symlink is not repeated on a second worker-worktree run, which then reports ready; a re-run must repeat it. (3) It is unchecked whether a worker needs the ignored `.claude/agent-forks.json` and `concept-skills.json`, which are not copied; decide and record which. (4) No live Claude session has been started in an ignored-mode worktree yet, and the 1 MiB `git ls-files` overflow has no test; cover both (the live start is this task's end-to-end criterion).

- Updated report from the same project (2026-12-05, `/tmp/claude-501/maestro-report-worker-worktree-excluded-task-file.md`): the refusal still happens on plugin 0.16.17. Managers there now skip the prepare step and launch workers from the main checkout. The resulting worktrees (e.g. `acces-portail-email-task-046`) have no `.claude/maestro-tasks/` and no `.claude/settings.local.json`, so those workers have no commit grant. This contradicts the "reported working" data point above for the commit steps. Aim for one launch path that every manager follows, not two. Until the fix lands, `ready` should not print a prepare step that is certain to fail without saying why.
- Revised after the manager's ticket review (2026-12-04, user-agreed): the earlier candidate of copying status and epic records into the worktree is dropped because it would break the one-source rule for the queue; the direction is now to extend task 163's copy of excluded `.claude` directories to the root runtime files in ignored mode.

## Blocked by

None — can start immediately
