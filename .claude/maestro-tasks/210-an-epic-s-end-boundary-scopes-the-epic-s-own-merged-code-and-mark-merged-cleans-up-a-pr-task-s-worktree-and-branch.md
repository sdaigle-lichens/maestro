# An epic's end boundary scopes the epic's own merged code, and mark-merged cleans up a PR task's worktree and branch

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Two follow-ups found at the end of epic multi-epic-coordination, both in Maestro's runtime code (TypeScript under the app's core, regenerated plugin libs, the hand-written task-status script) plus tests, the manager skill text and a plugin version bump.

1. Epic end boundary scope. When an epic has no recorded base commit (its end skills were configured after the epic started, so the start moment never recorded one), the end boundary today falls back to the tasks' touched surfaces, keeping only entries that name an existing file. For multi-epic-coordination that was 1 file (a skill markdown), so the refactor-scout scanned nothing, though the epic changed 35 source files. Fix: with no base, build the end scope from the files changed by each of the epic's tasks' recorded landing merge commits (the `landing.sha` the tracker keeps for a merged task; first-parent diff of each), minus bookkeeping paths (.claude/epics, .claude/maestro-tasks, scribe-output), keeping only files that still exist. Fall back to touched surfaces only for tasks with no recorded landing commit. A base, when recorded, still wins. Also record the base when an epic is opened or its first task is claimed, even if no boundary skills are configured yet, so a later-configured end list has a real base (assumed, unverified: check whether that already happens on epic creation before adding it).

2. mark-merged cleanup. `merge` removes the task worktree (no --force) and deletes the task branch (-d) after merging, restores session state from the worktree first, and drops session pointers aimed at it. `mark-merged`, used after a pull request was merged, does none of that, so task-NNN worktrees and branches pile up. Make mark-merged run the same cleanup, by extracting merge's cleanup block into one shared function both call (one implementation, not a copy). A squash or rebase merge leaves the branch not fully merged, so `branch -d` refuses: when `--merged-as` was given, or the PR head is not an ancestor of the default branch, report the exact `git branch -D task-NNN` command for the user instead of forcing it. When the sandbox blocks the worktree removal, print the exact `!` command, as merge's other blocked steps do. The manager skill's 'A pull request was merged' paragraph says the worktree and branch are now removed.

After editing the plugin-entries TypeScript, rebuild the plugin libs; the user runs `! pnpm refresh:runtime` for the mirrors. Patch bump of the maestro plugin version.

## Acceptance criteria

- [ ] An epic with no recorded base but merged tasks gets an end scope listing the source files those tasks' landing merges changed (bookkeeping paths excluded, deleted files dropped); a test builds such an epic in a real git repo and checks the scope
- [ ] A recorded base still decides the end scope exactly as before (existing boundary tests pass unchanged)
- [ ] A task with no recorded landing commit still contributes its existing touched surfaces
- [ ] mark-merged on a done task landed through a pull request removes its worktree and deletes its branch, restoring the session state from the worktree first, and prints what it removed; a real-git test covers a merge-commit PR
- [ ] After a squash merge (--merged-as) mark-merged does not force-delete the branch and prints the exact git branch -D command instead
- [ ] merge and mark-merged share one cleanup function; merge's behaviour and messages are unchanged (existing merge tests pass)
- [ ] The plugin libs are rebuilt, the parity test passes after the user's pnpm refresh:runtime, the maestro plugin version gets a patch bump, and just verify is green

## Touched surfaces

- apps/maestro/src/core/epic-boundary.ts (buildScope, base recording)
- apps/maestro/src/core/epics.ts (if the base is recorded at epic open)
- plugins/maestro/scripts/maestro-task-status.cjs (merge cleanup block, markMergedCommand)
- plugins/maestro/scripts/lib/*.cjs (generated) and .claude/scripts mirrors
- plugins/maestro/skills/maestro-manager/SKILL.md ('A pull request was merged')
- plugins/maestro/.claude-plugin/plugin.json (version, patch)
- apps/maestro/test/core (boundary scope and mark-merged tests)

## Blocked by

None — can start immediately
