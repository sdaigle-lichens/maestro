# Review brief — task 191 (manager review, round 1)

## Goal

Three follow-ups to 189 for Docker workers: (1) a container can't move host branch refs other than its own task branch, (2) the done-report commit range excludes commits already on main after a rebase onto a newer host commit, (3) a containerized Maestro command never acts on or overwrites a stale host `status.json` / epic `state.json` / task file.

## Deviations

- **Item 2, approvals:** `approval-check` / `approval-request` have no commit-range logic (they use the worktree HEAD), so only the done-report guard (`checkReportCommit`) changed. The miscount was reproduced first with 2 failing tests.
- **Item 3, mechanism:** instead of reading host files directly, every writer leaves an empty stamp file named after the content it wrote, in a git-ignored `.stamps/` folder beside it (a new filename is always visible in the container). A container refuses a file whose content matches no stamp.
- **Task files:** staleness is detected only through `## Blocked by` disagreeing with the tracker.
- **Not guarded:** `plan`, `claim`, `release`, `worktree` (they don't touch tracker content).
- **Ref guard:** a worker can bypass the hook on purpose (`git -c core.hooksPath=`); only the default branch ref and `packed-refs` are hard-blocked (read-only mounts).
- **Live Docker verification not yet done** (needs the user, with `!`).

## Decisions

- Ref guard = `reference-transaction` hook + read-only mounts (the user chose this, "Hook + mounts").
- The launcher never overwrites an existing project hook; it warns, and also warns when `core.hooksPath` points outside `.git/hooks`.
- Stale refusal says `out of date in this container`, writes nothing, and says to relaunch with `--resume` or run on the host.
- Host commands (`merge`, `switch-back`, `rebase`, `mark-merged`, `land-result`) re-stamp on exit, since git rewrites `status.json` without a stamp.
- `plugin.json` patch bump to 0.15.30.

## Touches

- `apps/maestro/src/core/worker-runtime.ts`, `landing-guards.ts`, `tasks.ts`, `epics.ts`
- `apps/maestro/src/core/plugin-entries/maestro-worker-runtime.ts`, `maestro-epic.ts`
- `plugins/maestro/scripts/maestro-tasks.cjs` (hand-written stamp twin), generated libs
- `plugins/maestro/skills/maestro-manager/SKILL.md`, orchestrator template
- `plugins/maestro/.claude-plugin/plugin.json`
- New tests: `landing-guards-191`, `worker-ref-guard-191`, `shared-stamp-191`; `epics-cli.test.ts` adjusted for `.stamps`

## Sibling impact

- Every epic's `state.json` and `status.json` writer now writes a stamp: other epics' managers and workers get a `.stamps/` folder (git-ignored).
- Workers launched before this lands have no stamps: they must be relaunched or `--resume`d to run guarded commands.
- Task 188's resume flow is touched only through the launcher stamping at launch.

## Questions

- Is stamp-based detection (rather than reading through a fresh mount) acceptable as "see the current content or refuse"?
- Is the task-file staleness check (`## Blocked by` only) enough for this ticket?
