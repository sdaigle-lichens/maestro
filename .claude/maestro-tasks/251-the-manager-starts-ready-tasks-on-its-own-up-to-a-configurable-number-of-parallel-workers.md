# The manager starts ready tasks on its own up to a configurable number of parallel workers

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Epic manager-worker-messaging. Today the manager asks the user before starting each batch of ready tasks (Spawning workers, "Ask once"; after a task finishes it only offers the next one), and the worker cap is fixed at 5 unless the user asks for `ready --cap <n>`. Add two settings to `.claude/maestro.json`, both editable on the desktop app's `/maestro` page: `auto_spawn_workers` (boolean, default off) and `max_parallel_workers` (integer of at least 1, default 5, the value `ready` uses as its cap when `--cap` is not given). With `auto_spawn_workers` on, the manager starts every `[spawn]` task without asking: when it opens or resumes the epic, and each time a finished task frees a slot. Everything else is unchanged: the merge-plan table and its order still decide what starts, tasks waiting on a merge still wait, the epic start boundary still runs first, the cap still holds, and a launch the user must finish (a `!` worktree command, a missing token or image) is still handed to the user. The manager tells the user in one line which workers it started. Code in the config slice, the `/maestro` page, the `ready` command (the cap default), the manager skill text, tests, generated libs and mirrors, and a plugin version bump.

## Acceptance criteria

- [ ] Both settings are in maestro.json with their defaults and editable on the /maestro page
- [ ] `ready` uses max_parallel_workers as its cap when --cap is not given; --cap still wins
- [ ] With auto_spawn_workers on, the manager starts the [spawn] tasks on open/resume and when a slot frees, without asking, following the merge-plan order; with it off, it asks exactly as today
- [ ] Full suite green, parity test green, plugin version bumped (patch)

## Touched surfaces

- apps/maestro/src/core config slice and the /maestro page (shared with 249)
- apps/maestro/src/core/epics.ts and plugin-entries/maestro-epic.ts (ready cap)
- plugins/maestro/skills/maestro-manager/SKILL.md (shared)
- plugins/maestro/scripts/lib/*.cjs (generated) and .claude/scripts mirrors
- plugins/maestro/.claude-plugin/plugin.json (version)
- parallel OK, merge order: 248, 249, 250, this task, the post-mortem task, 247; each later one rebases and bumps again

## Blocked by

None — can start immediately
