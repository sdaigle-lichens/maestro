# Task 210 direction brief (round 1)

## Goal
Epic end scope with no recorded base is built from each merged task's landing merge (first-parent diff, bookkeeping paths dropped, existing files only), and mark-merged runs the same worktree/branch cleanup as merge.

## Deviations
- Not yet tested: the worker container is arm64 Linux but node_modules are macOS, so esbuild/vitest cannot run here. Libs not regenerated; tests for the new behaviour not yet written (@test step). Verification needs the host.
- maestro-epic.cjs create now calls epics.recordEpicBase, which exists only after the libs are rebuilt (pnpm refresh:runtime).

## Decisions
- Base was NOT recorded at epic creation before; added recordEpicBase, called from maestro-epic.cjs create and from the start boundary when no skills are configured. It never moves an existing base.
- Tasks with no landing commit or an undiffable one keep their touched surfaces. A recorded base still wins.
- merge's cleanup block extracted into cleanUpTaskCheckout, shared by merge and mark-merged; merge messages unchanged.
- With --merged-as, or a PR head not on the default branch, mark-merged keeps the branch and prints the exact git branch -D task-210-style command; a blocked worktree removal prints the exact ! command.

## Touches
apps/maestro/src/core/epic-boundary.ts; apps/maestro/src/core/plugin-entries/maestro-epic.ts; plugins/maestro/scripts/maestro-task-status.cjs; plugins/maestro/scripts/maestro-epic.cjs; plugins/maestro/skills/maestro-manager/SKILL.md; plugins/maestro/.claude-plugin/plugin.json (0.16.1 -> 0.16.2).

## Sibling impact
Other epics' end boundaries gain the landing-merge scope when they have no base. Plugin libs and .claude/scripts mirrors stale until the user runs pnpm refresh:runtime.

## Questions
- Is recording the base at epic creation in maestro-epic.cjs create within the ticket's intent (it said to check first; it did not happen before)?
