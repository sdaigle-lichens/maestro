# Manager review: task 217 (round 1)

## Goal
A Docker worker shows in herdr's agents pane with its live state. In-container hooks write the state to a file in the already-mounted kept-conversation folder; the host launcher polls it and relays it with `herdr pane report-agent` / `release-agent`.

## Deviations
- None from the ticket's direction. Resume command is passed to `report-agent` (the ticket allowed skipping it).
- Existing tests that banned any "herdr" text in the run args were changed to "no socket, no HERDR_* env, no herdr mount", because the hook command now contains the word.
- Live-check step 7 for 281 was run on task-217 itself, then reset (already reported, r181).

## Decisions
- State mapping: SessionStart/Stop/idle_prompt -> idle; UserPromptSubmit/PostToolUse/PreToolUse -> working; permission_prompt, elicitation_dialog and PreToolUse(AskUserQuestion) -> blocked; SessionEnd -> release. A wait for the manager is plain idle, no Maestro-specific state.
- File polled every ~300 ms (fs.watch is unreliable on Docker mounts); only the whitelisted states are relayed, always as argv, never through a shell.
- docker run becomes an async spawn with inherited stdio, awaited on close; signal no-op listeners, exit code (1 when null) and cleanup kept. The stale state file is deleted before launch.
- No herdr outside a pane or without herdr on PATH: relay does nothing.
- Image `layout` 10 -> 11 so existing worker images rebuild; plugin patch bump 0.16.49.

## Touches
- apps/maestro/src/core/worker-herdr-relay.ts (new), worker-runtime.ts, plugin-entries/maestro-worker-runtime.ts
- plugins/maestro/scripts/maestro-worker-runtime.cjs (launcher), generated lib/maestro-worker-runtime.cjs and lib/maestro-epic.cjs, plugin.json
- tests: worker-herdr-relay-217.test.ts (new, 30 tests), worker-runtime.test.ts, worker-runtime-cli.test.ts

## Sibling impact
- Same launcher, image layout and version as 216 (merged). Version and libs overlap 213 and 212: whoever merges second rebases and rebuilds.
- lib/maestro-epic.cjs is regenerated because epics.ts imports worker-runtime.ts. Parity needs `pnpm refresh:runtime` on the host.

## Questions
- None. Whether herdr lists a pane reported this way is still unverified; the done report will carry the host steps.
