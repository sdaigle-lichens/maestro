# Commit request — task 391

Branch task-391, worktree /home/superadmin/gits/maestro-task-391, current HEAD 00b1711d63de9429d90b80f662a04dbd932edaf5 (the epic base; nothing committed yet).

## Proposed message
```
fix(workers): stale Docker worker's done, post-mortem-add and --unreachable read the stamp's copy (391)

Each stamp in .stamps/ now carries a copy of the text it names. In a container whose
view of a host-renamed file is stale, readCurrentShared reads that copy only when its
sha256 gives the stamp's name, so done (after a manager answer or another task's
tracker write), post-mortem-add and approval-request --unreachable succeed with no
restart. A missing, forged, mismatched, oversized, multi-link or duplicated copy still
refuses and writes nothing. Worker and manager --resume wording narrowed to the cases
that still need it. p098 does not reproduce through the normal flow.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

## Files (28, staged by path)
- .claude/scripts/lib/maestro-agent-sync.cjs
- .claude/scripts/lib/maestro-epic.cjs
- .claude/scripts/lib/maestro-report-reconcile.cjs
- .claude/scripts/lib/maestro-session.cjs
- .claude/scripts/lib/maestro-stop-instructions.cjs
- .claude/scripts/lib/maestro-tasks.cjs
- .claude/scripts/lib/maestro-worker-runtime.cjs
- .claude/skills/task-queue/sub-concepts/task-files.md
- apps/maestro/src/core/epics.ts
- apps/maestro/src/core/plugin-entries/maestro-session.ts
- apps/maestro/src/core/runtime-instructions.ts
- apps/maestro/src/core/shared-stamp.ts
- apps/maestro/src/core/tasks.ts
- apps/maestro/test/core/done-stale-221.test.ts
- apps/maestro/test/core/post-mortem-items-252.test.ts
- apps/maestro/test/core/shared-stamp-191.test.ts
- apps/maestro/test/core/stale-body-and-epic-state-200.test.ts
- plugins/maestro/scripts/lib/maestro-agent-fork.cjs
- plugins/maestro/scripts/lib/maestro-agent-sync.cjs
- plugins/maestro/scripts/lib/maestro-epic.cjs
- plugins/maestro/scripts/lib/maestro-report-reconcile.cjs
- plugins/maestro/scripts/lib/maestro-session.cjs
- plugins/maestro/scripts/lib/maestro-stop-instructions.cjs
- plugins/maestro/scripts/lib/maestro-tasks.cjs
- plugins/maestro/scripts/lib/maestro-worker-runtime.cjs
- plugins/maestro/skills/maestro-manager/references/containerized-worker.md
- plugins/maestro/skills/maestro-manager/references/docker-workers.md
- apps/maestro/test/core/stale-copy-391.test.ts

## Verified (uncommitted tree; these exact files)
- just typecheck: pass
- vitest, 17 affected files incl. parity.test.ts (after the host's refresh:runtime) and the new stale-copy-391.test.ts: 345/345 pass
- Reviewer round 2: SUCCESS; cold review: SUCCESS; test step: SUCCESS
- full verification left to the landing (the merge turn's `tested` run)

## Notes
- plugin.json version bump left to the merge turn (project rule: every change under plugins/maestro bumps a patch).
- The .claude/scripts mirrors are the host's refresh:runtime output.
