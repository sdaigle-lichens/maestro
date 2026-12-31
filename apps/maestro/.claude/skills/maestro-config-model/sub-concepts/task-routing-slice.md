# Task-routing slice

`MaestroTaskRoutingSlice` is `{ use_maestro_tasks: boolean }` (`046`), a top-level SIBLING of the skill
lists: those are the orchestrator's Step 1/7 skills, this is a Step 4 concern. Absent means **off**.

## Two readers that must agree

`resolveUseMaestroTasks` (`config.ts`) returns true only for a `version: 3` config whose value is strictly
`true`. The version check is inline because it must also hold for a **raw, unnormalized** config.

`plugins/maestro/scripts/maestro-step4-gate.cjs` cannot import from `src/core` (it is a project-only
script), so it re-implements the rule with `fs`. **A change to the resolution rule has to be made in
both.** It always prints exactly one line, never silence: naming `/to-maestro-tasks` when true, a neutral
line when false, absent or corrupt. See `maestro-architecture` (root `.claude/skills`) for what the line
does and why a missing script kills `/maestro` outright rather than degrading.

## Two writers

- **The hook** `plugins/maestro/scripts/maestro-enable-task-routing.js` (`047`), registered like
  `maestro-step0.js` (`UserPromptExpansion` matcher `to-maestro-tasks`, `PreToolUse` matcher `Skill`),
  sets the field to `true` when `/to-maestro-tasks` is invoked by either entrance. It uses neither
  `resolveUseMaestroTasks` nor `mergeSlice`: it reads the file with `fs`, mutates that one key and writes
  back with `JSON.stringify(cfg, null, 2)`, matching `writeConfig` byte for byte. A read failure (missing
  file, corrupt JSON, non-object shape) or an already-`true` value is a silent no-op.
- **`TaskRoutingCard`** (`048`) in the Skills section of `/maestro` saves on every click, no Save button, through
  `data:task-routing` / `project:task-routing:set` and the `task-routing` arm. The read handler never
  rejects (off with no project open); the set handler throws `"No project is open."` with no project and
  re-resolves the renderer's value through `resolveUseMaestroTasks` before saving.

Both re-read the file and change only this key, so neither clobbers another slice.

## Trap: a resolver can exist and still be unreachable

A new resolver or slice type in `config.ts` / `types.ts` must also be re-exported from what
`main/ipc.ts` and `shared/ipc.ts` import: `core/index.ts` for the value, `core/contracts.ts` for the type.
`046` missed both, and its unit tests passed anyway because they import `config.ts` directly.

## Files

`src/core/types.ts`, `src/core/contracts.ts`, `src/core/config.ts`, `src/core/index.ts`,
`src/shared/ipc.ts` (`TaskRoutingData`), `src/main/ipc.ts`, `src/preload/index.ts`,
`src/renderer/src/components/maestro-settings/skills-section.tsx` (`TaskRoutingCard`), and the two plugin scripts above.
