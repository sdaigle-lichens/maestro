# Manager review brief, task 271

## Goal
Let a sandboxed epic manager run finish-worker and a real prune in its own session: grant read as well as write on the two worker folders, and move the worker-image lock under the granted workers cache folder.

## Deviations
- Documentation (item 3) is not done by @backend; @scribe does it later on the path. The version bump (0.16.41) and regenerated libs are done.
- Mirrors under .claude/scripts and the parity test wait for the host `pnpm refresh:runtime` (containerized worker).

## Decisions
- New `workerProjectSegment(projectRoot)` in worker-runtime.ts is the single builder of `<project>-<hash8>`; workerTranscriptDir, workerModulesDir and the lock path use it. maestro-install.js keeps its own mirrored copy as before.
- `workersCacheAllowEntries` unchanged in meaning; new `workerModulesAllowEntries` and `workerSandboxEntries` (both folders), written to allowRead and allowWrite by both installers and removed by both uninstallers (only emptied lists/objects dropped).
- Lock dir is now <home>/.cache/maestro/workers/<project>-<hash8>/.locks/worker-image; nothing under ~/.config/maestro.

## Touches
install.ts, uninstall.ts, worker-runtime.ts, worker-lock.ts, plugin-entries/maestro-worker-runtime.ts; plugins/maestro maestro-install.js, maestro-uninstall.js, maestro-worker-runtime.cjs, generated lib, plugin.json; tests worker-sandbox-grant-271 (new), workers-cache-allow-248, channel-allow-rule, worker-worktree-204.

## Sibling impact
worker-runtime.ts and the launcher overlap 217 and 256, finish-worker overlaps 238 and 259; whoever merges second rebases. lib/maestro-epic.cjs also regenerated (small diff).

## Questions
None.
