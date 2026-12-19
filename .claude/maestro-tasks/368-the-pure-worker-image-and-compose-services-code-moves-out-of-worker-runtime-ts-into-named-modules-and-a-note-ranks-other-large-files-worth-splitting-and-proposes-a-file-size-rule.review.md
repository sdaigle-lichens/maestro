# Direction brief — task 368, round 1

## Goal
Move the pure code out of worker-runtime.ts into named pure modules with no behaviour change. Also write a large-files note, rebuild the libs, bump the plugin patch version and refresh the mirrors.

## Deviations
- No real deviations. The split follows the ticket's example and adds a third module for prune planning.
- The image-record group reads and writes a record file under HOME, so it is not strictly pure. It moved as one group anyway, as the ticket asks.
- `isJsonObject` is now exported from worker-runtime.ts so the new modules can reuse it.

## Decisions
- New modules: worker-services-config.ts (compose services: parseWorkerServices, servicesProjectName, checkWorkerServices, servicesOverrideYaml and helpers), worker-image-record.ts (ImageRecord and its read, write, remove, prune and check functions), worker-prune-plan.ts (planPrune, formatPrune, formatBytes and the prune types).
- Imports go one way: the new modules import from worker-runtime.ts, and worker-runtime.ts imports none of them, so there are no cycles.
- worker-runtime.ts re-exports nothing. index.ts and both plugin entries import straight from the new modules.
- worker-services.ts and worker-prune.ts import from the new modules and keep their injected runners. They hold no pure planning code.
- worker-runtime.ts is down from 3,730 to 3,155 lines.
- plugin.json is bumped from 0.16.129 to 0.16.130 (patch).

## Touches
- New: apps/maestro/src/core/worker-services-config.ts, worker-image-record.ts, worker-prune-plan.ts
- Edited: worker-runtime.ts, worker-services.ts, worker-prune.ts, index.ts, types.ts (comment only), plugin-entries/maestro-epic.ts, plugin-entries/maestro-worker-runtime.ts
- Tests (import paths only, no assertion changes): image-check-355, worker-cleanup-180, worker-services-287, worker-services-launch-287, worker-services-lifecycle-287
- Generated: plugins/maestro/scripts/lib/maestro-epic.cjs, maestro-worker-runtime.cjs. Both bundles export exactly the same names as before.
- Note: .claude/maestro-tasks/notes/368-large-files.md (ranked splits with token estimates, plus a proposed file-size rule)
- Proposed guarded-files.txt lines (the user adds them): apps/maestro/src/core/worker-services-config.ts, apps/maestro/src/core/worker-image-record.ts, apps/maestro/src/core/worker-prune-plan.ts

## Sibling impact
- epics.ts is not touched. Task 365 has already merged.
- Of the parallel tasks (guard helpers, the 361 follow-up), whichever merges second re-bumps the version and reruns refresh:runtime.

## Questions
- None. A host-side `pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-368 refresh:runtime` will be requested before the commit stop.

## Verified
- Working tree on top of aff0d39c, uncommitted.
- Typecheck and lint pass. 1,183 affected tests pass. The 2 parity failures come only from the stale .claude/scripts mirrors, which the refresh fixes.
- Full verification left to the landing.

## Proposed commit (stop: commit, base aff0d39c307ac6d5f4adc566dea218f3d75c3833)

Files staged by path (32):
- .claude/maestro.json
- .claude/scripts/lib/maestro-epic.cjs
- .claude/scripts/lib/maestro-worker-runtime.cjs
- .claude/skills/task-queue/SKILL.md
- .claude/skills/task-queue/sub-concepts/epics.md
- .claude/skills/workers-and-landing/SKILL.md
- .claude/skills/workers-and-landing/sub-concepts/container.md
- apps/maestro/.claude/skills/maestro-config-model/SKILL.md
- apps/maestro/.claude/skills/plugin-libs-parity/SKILL.md
- apps/maestro/src/core/index.ts
- apps/maestro/src/core/plugin-entries/maestro-epic.ts
- apps/maestro/src/core/plugin-entries/maestro-worker-runtime.ts
- apps/maestro/src/core/types.ts
- apps/maestro/src/core/worker-prune.ts
- apps/maestro/src/core/worker-runtime.ts
- apps/maestro/src/core/worker-services.ts
- apps/maestro/test/core/image-check-355.test.ts
- apps/maestro/test/core/worker-cleanup-180.test.ts
- apps/maestro/test/core/worker-services-287.test.ts
- apps/maestro/test/core/worker-services-launch-287.test.ts
- apps/maestro/test/core/worker-services-lifecycle-287.test.ts
- plugins/maestro/.claude-plugin/plugin.json
- plugins/maestro/scripts/lib/maestro-epic.cjs
- plugins/maestro/scripts/lib/maestro-worker-runtime.cjs
- scribe-output/maestro-config-model.ast.json
- scribe-output/plugin-libs-parity.ast.json
- scribe-output/task-queue.ast.json
- scribe-output/workers-and-landing.ast.json
- .claude/maestro-tasks/notes/368-large-files.md
- apps/maestro/src/core/worker-image-record.ts
- apps/maestro/src/core/worker-prune-plan.ts
- apps/maestro/src/core/worker-services-config.ts

Message:

```
refactor(worker): move pure services, image-record and prune-planning code out of worker-runtime (task 368)

- New pure modules: worker-services-config.ts (compose services), worker-image-record.ts
  (image record), worker-prune-plan.ts (planPrune, formatPrune, formatBytes)
- worker-services.ts and worker-prune.ts import from them and keep their injected runners
- worker-runtime.ts goes from 3,730 to 3,155 lines, with no behaviour change; test edits are import paths only
- Note .claude/maestro-tasks/notes/368-large-files.md ranks other large files and proposes a file-size rule
- Rebuild the plugin libs and refresh the mirrors; bump maestro to 0.16.130

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

Verified on the working tree: typecheck passed, lint passed, and 151 of 151 affected tests passed (worker services, cleanup, image-check, pinned-image-prune and parity) after the host refresh. Full verification left to the landing.
Proposed guarded-files.txt lines (for the user to add): apps/maestro/src/core/worker-services-config.ts, apps/maestro/src/core/worker-image-record.ts, apps/maestro/src/core/worker-prune-plan.ts.

## Merge turn: commit stop for 0bda8156de24133206e2a5b7ea484ef16fe9de73

Plan: merge the handed base 8e6dfad0d1ad70b8d9d7a3cc3dc81d9fcdffe3ba into task-368 (no rebase). Resolve any conflict in the worktree. Re-bump plugins/maestro/.claude-plugin/plugin.json to the next patch after main's version, then ask the host to rerun refresh:runtime and rebuild the libs. Commit message for the follow-up: "chore(plugin): bump maestro to <next> for task 368 after merging main". Then run tested --base 8e6dfad0 and ask for the merge approval.

## Merge stop: 3432a34bc609f951cb446bfec1dbe1c761217850

- Merged the handed base 8e6dfad0 into task-368 as 3432a34b. The only conflicts were scribe-output/{plugin-libs-parity,task-queue,workers-and-landing}.ast.json, regenerated with code-graph extract and apply from the merged SKILL.md files.
- plugin.json is bumped to 0.16.131, and .claude/maestro.json runtimeVersion to 0.16.131, as in the 365 precedent. The plugin libs rebuild unchanged, and parity passes 44 of 44.
- `tested --base 8e6dfad0`: pnpm verify exited 0 on 3432a34b. The record is GREEN, so the full verification is green on 3432a34b.
- Plan: the host runs the printed `excluded merge` command for this task (--no-ff into main, worktree and branch kept per container rules).
- Host-run files in the branch: .claude/maestro.json, .claude/scripts/lib mirrors, .claude/skills/**. They need the user's recorded answer.
