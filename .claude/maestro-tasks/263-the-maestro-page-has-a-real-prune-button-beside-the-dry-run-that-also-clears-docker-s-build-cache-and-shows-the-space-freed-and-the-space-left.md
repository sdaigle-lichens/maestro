# The /maestro page has a real Prune button beside the dry run that also clears Docker's build cache and shows the space freed and the space left

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Asked by the user 2026-12-07 after low disk space from worker image builds. Today the app's /maestro page (worker image card) has a 'Prune dry run' button that runs the project's launcher `prune --dry-run` in the main process and shows its output (confirmed by the manager: renderer route maestro.tsx runImage, IPC workerImagePruneDryRun in main/ipc.ts and shared/ipc.ts, preload workerImage.pruneDryRun, logic in core/worker-prune.ts which already totals the bytes of the images it would remove). Build: a 'Prune' button next to the dry run that, after the user confirms in a dialog, runs the real prune (this project's old worker images and stopped worker containers, with the launcher's existing rules: never the current tag, an image a running container uses, or another project's image) and then Docker's build cache prune (`docker builder prune -f`). The confirmation dialog must say plainly that the build cache is shared by every project on this machine, not just this one, so the next image build of any project starts from scratch (about 5 minutes observed). Prefer adding the build-cache step to the launcher's own prune command as an option (for example --build-cache) so the CLI and the app do the same thing; the app passes it. After the run the card shows: what was removed, the space freed (images from worker-prune's byte total plus the reclaimed space Docker reports for the build cache), and the space left, meaning the free space on the disk Docker stores its data on. On Docker Desktop that disk is a virtual disk, so the builder decides the most honest source (for example `docker system df` usage plus the host volume's free space) and labels each number with what it is; an unknown value says unknown rather than guessing. With no Docker, or Docker not running, the button reports that and changes nothing. A prune waits for a build in progress, as the launcher's lock already does. Includes the TypeScript change in core, main, preload and renderer, tests for the prune plan and output parsing (no Docker, nothing to remove, images plus build cache), the generated library rebuild, the plugin patch version bump if the launcher changes, the refresh of this repo's tracked copies, the parity test, and the maestro-architecture docs on the worker image.

## Acceptance criteria

- [ ] The /maestro page shows a Prune button beside Prune dry run; it asks for confirmation, and the dialog says the build cache is shared by every project on the machine
- [ ] Prune removes this project's old worker images and stopped worker containers under the launcher's existing rules, then clears Docker's build cache; the CLI prune can do the same with an option
- [ ] After a run the card shows what was removed, the space freed and the space left, each labelled with its source; an unknown value is shown as unknown
- [ ] With Docker missing or not running the button says so and nothing changes; a prune during an image build waits for it
- [ ] Tests cover no Docker, nothing to remove, and images plus build cache; the plugin version gets a patch bump if the launcher changed, generated libraries and tracked copies are current, the parity test passes and the full suite is green

## Touched surfaces

- apps/maestro/src/core/worker-prune.ts, core/worker-launcher.ts, core/plugin-entries/maestro-worker-runtime.ts (prune option)
- apps/maestro/src/main/ipc.ts, shared/ipc.ts, preload/index.ts, renderer/src/routes/maestro.tsx (worker image card)
- plugins/maestro/scripts/maestro-worker-runtime.cjs, generated lib maestro-worker-runtime.cjs, .claude/scripts mirrors (shared, generated)
- plugins/maestro/.claude-plugin/plugin.json (version, patch bump, shared)
- .claude/skills/maestro-architecture worker image docs
- Overlaps 260 (plugin.json, generated libs) and 256 (worker-runtime): parallel OK, whoever merges second rebases and takes the next patch version

## Blocked by

None — can start immediately
