# Review brief: task 251 (round 1, manager review)

## Goal
Two maestro.json settings, `auto_spawn_workers` (default off) and `max_parallel_workers` (default 5, the cap `ready` uses without --cap), editable on /maestro; with auto-spawn on the manager starts [spawn] tasks without asking.

## Deviations
None from the ticket. The cap default now lives in `readyTasks` (reads config); the CLI no longer passes a default, so --cap still wins. `DEFAULT_SPAWN_CAP` kept as an alias.

## Decisions
- A new `manager-spawn` config slice writes only the two keys; defaults are stored as key absence; only boolean true is on; a non-integer or value below 1 resolves to 5.
- New IPC pair `data:manager-spawn` / `project:manager-spawn:set`, modelled on the closed-managers pair.
- Skill text branches on the setting: on, no question and a one-line report of what started; off, unchanged.

## Touches
- apps/maestro/src/core: types.ts, config.ts, contracts.ts, index.ts, epics.ts, plugin-entries/maestro-epic.ts
- apps/maestro/src/shared/ipc.ts, preload, main/ipc.ts
- renderer routes/maestro.tsx (Worker spawning card), utils/manager-spawn.ts
- plugins/maestro/skills/maestro-manager/SKILL.md, plugin.json 0.16.22, generated libs and mirrors
- tests: manager-spawn-251 (core and renderer), epics-cli

## Sibling impact
Shares the /maestro page and the manager skill text with 249 and 250; later tasks rebase and bump again.

## Questions
None.
