# A host epic worker can be prepared and launched in a project installed in ignored mode

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

In a project installed with `--ignore-mode ignored` (the installer puts `/.claude/` in `.git/info/exclude`; its JSON reports `ignoreMode: "ignored"`), the host-worker prepare step that `maestro-epic.cjs ready` prints (`maestro-task-status.cjs worker-worktree '<task>.md'`) refuses every task: `worker worktree for "<task>.md" REFUSED — .claude/maestro-tasks/<task>.md is not committed on dev, so a worktree started from it would not contain the task file. Nothing was created. Commit the task file on dev first, then run this again.` An ignored task file can never be committed, so no task in any epic of such a project can be spawned the 0.16.5 way. Reported by the walking-skeleton manager from the project acces-portail-email (runtime and plugin 0.16.5); repro: `ready walking-skeleton` lists a [spawn] task, step 1 (prepare) is refused, `git check-ignore -v` on the task file shows `.git/info/exclude:11:/.claude/`. Their workaround was the pre-0.16.5 launch from the main checkout (`claude -n '<name>' --model 'sonnet' '/maestro .claude/maestro-tasks/<task>.md'`); that the 0.16.5 orchestrator accepts that path is now reported working by the walking-skeleton manager (worker walking-skeleton-024 started from the main checkout, claimed its task, created its own worktree and branch task-024, and reached its manager review step; its commit, rebase and merge steps in ignored mode are not yet confirmed). Treat it as a reported data point and re-verify it in this task.

When done, in ignored mode a host worker is prepared and launched with no commit of the task file and no hand step by the user, and the launch commands `ready` prints are ones that actually work. Candidate directions, not prescribed: the prepare step copies the ignored task file (and whatever else from `.claude/` the worker needs: status and epic records, channels, local settings) into the new worktree; or `ready` prints the main-checkout launch command in ignored mode. Confirm first, before choosing, how the orchestrator, the worker's claim and the worktree-adoption logic behave for each (assumed, unverified: that a worker started from the main checkout creates or adopts its own worktree, and that a copied task file keeps its claim and `status.json` entry consistent with the main checkout's). Tracked mode must not change: an uncommitted task file is still refused there. The commit grant the prepare step writes into the worktree's own gitignored settings.local.json stays idempotent. Also check the Docker path (`maestro-worker-runtime.cjs run`, which makes its own worktree and mounts the repo) in ignored mode and fix it if it hits the same refusal. The change is in published plugin code (the task-status script, likely generated from its TypeScript source), so it includes tests for both modes, a plugin version bump, regenerated libs and their mirrors, and the docs that describe the prepare step, including messages in source code.

## Acceptance criteria

- [ ] The cause is confirmed (the committed-on-default-branch check in the prepare step, with the task file excluded by `.git/info/exclude`) before the fix is chosen, and what a worker needs from an ignored `.claude/` in its worktree is listed
- [ ] In a project installed with `--ignore-mode ignored`, `maestro-epic.cjs ready` prints a host launch sequence that works end to end: the worker starts, claims its task, runs in its own task worktree, and can read its task file and the epic and status records, with no commit of the task file
- [ ] The launch path chosen is verified against the orchestrator's claim and worktree-adoption logic, not assumed
- [ ] In a tracked-mode project an uncommitted task file is still refused with the same message, and a committed one works exactly as before
- [ ] The Docker worker launch is checked in ignored mode and works, or the cause and the fix are named
- [ ] Re-running the prepare step stays idempotent and keeps existing local settings and the commit grant
- [ ] Tests cover both modes (ignored and tracked) for the prepare step and the launch commands `ready` prints; the full suite is green
- [ ] The plugin version is bumped (patch), libs are regenerated, `pnpm refresh:runtime` mirrors are current, the parity test passes, and the docs describing the prepare step (maestro-manager skill, task-queue skill) are updated

## Touched surfaces

- plugins/maestro/scripts/maestro-task-status.cjs and its source apps/maestro/src/core/plugin-entries/* (worker-worktree prepare path, `ready` launch commands)
- plugins/maestro/scripts/maestro-worker-runtime.cjs (Docker launch, check only)
- plugins/maestro/.claude-plugin/plugin.json (version, patch bump)
- plugins/maestro/scripts/lib/*.cjs and .claude/scripts mirrors (generated, shared)
- plugins/maestro/skills/maestro-manager/SKILL.md and the task-queue skill (docs)
- Overlap with task 218, which edits the same prepare path (the commit grant): parallel OK, merge order 218 then this task, this task rebases and rebuilds the libs; whoever merges bumps the version

## Blocked by

None — can start immediately
