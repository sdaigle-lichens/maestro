# A host worker brings in the default branch through a merge turn as a Docker worker does instead of a host rebase

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Today, when a host worker's branch conflicts with the default branch, the merge plan prints two host-side rebase steps (`rebase-start`, `rebase-continue`) that the user runs as `!` commands, because inside the sandbox a rebase cannot move `task-NNN` (the `218` advance-branch helper only fast-forwards). Docker workers instead get a merge turn (`288`/`297`): the manager hands over the default branch's commit, the worker runs `git -C <worktree> merge <sha>`, resolves conflicts in its worktree, commits, and runs `tested`. Give host workers the same merge turn, so the host rebase and its `!` commands go away for them.

**Precondition, first, live:** the merge commit sits on top of the old branch tip, so moving `task-NNN` to it should be a fast-forward the `218` helper allows. This is assumed, unverified. Prove it live under Claude Code's real Linux sandbox in a host worker's worktree (a merge commit made on a detached HEAD or directly, then the helper advancing the branch) before building on it. If it does not hold, stop and report what blocked it instead of building a workaround.

Then: the `merge-turn` command, the merge-turn gate (today limited to a container worker) and the merge plan (its Docker-only branch for a conflicting task) accept a host task, so a conflicting host task gets the merge-turn instruction instead of rebase steps. Unchanged: a host worker's commit approval for the merge commit stays the user's (manager approval never covers a host worker); `pnpm refresh:runtime` stays a `!` command for the user, by design (`258`); the host's `merge` for a host worker still runs the project's verification as today unless the existing VERIFY SKIPPED rule applies.

Documentation: the maestro-manager skill (merge turn, the loop, the host rebase passage), land-the-task, and this repo's workers-and-landing and maestro-architecture skills describe the host merge turn. Plugin patch bump, generated libs rebuilt, parity test.

## Acceptance criteria

- [ ] The done report records the live check: under Claude Code's real Linux sandbox, the `218` helper moves a host worker's `task-NNN` to its merge commit (or the task stopped and reported why not)
- [ ] For a host task whose branch conflicts with the default branch, merge-plan prints the merge-turn instruction and no rebase-start/rebase-continue steps
- [ ] `merge-turn` and the merge-turn gate accept a host task; the gate accepts the host worker's one merge commit under its commit approval only while the task holds the turn, and a host worker's approvals stay the user's
- [ ] Tests cover the host merge turn: merge plan output, gate decision, and the branch advance
- [ ] The manager skill, land-the-task, workers-and-landing and maestro-architecture describe the host merge turn; no published text still tells the user to run the host rebase steps for a host worker
- [ ] Plugin patch version bumped, generated libs rebuilt, parity test green; full verification green at the landing

## Touched surfaces

- apps/maestro/src/core/merge-turn-gate.ts
- apps/maestro/src/core/landing-plan.ts
- apps/maestro/src/core/plugin-entries/maestro-epic.ts and maestro-task-status entry (merge-turn command)
- the 218 advance-branch helper (read; changed only if the live check requires it)
- plugins/maestro/skills/maestro-manager/SKILL.md, plugins/maestro/skills/land-the-task/SKILL.md
- .claude/skills/workers-and-landing/, .claude/skills/maestro-architecture/
- plugins/maestro/scripts/lib/*.cjs and .claude/scripts mirrors (generated)
- plugins/maestro/.claude-plugin/plugin.json (version)
- parallel OK with the branch-name-is-a-folder task of this batch: merge order that task first, this one second, bringing main in (both touch landing-plan.ts, version and libs)
- task 289 (containerized-workers) shares the plugin version, libs and maestro-task-status: whoever merges second rebases, rebuilds and re-bumps

## Blocked by

None — can start immediately
