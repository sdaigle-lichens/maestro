# Review 264: direction brief

## Goal
A `--resume` uses the Code Mode its kept conversation was started with, not the epic worker record's first-write-wins value.

## Deviations
- The refused-resume message cannot detect a Code Mode mismatch (the launcher cannot see Claude's refusal reason). It prints one line on any non-zero docker exit of a `--resume` run: `resume failed: if Claude refused over Code Mode, this launch used Code Mode on|off from <source>`. A stricter detector was not attempted.
- The source of the resumed value is also printed on every resume: `resuming with Code Mode on|off (from the kept conversation | the epic worker record | maestro.json)`.

## Decisions
- Followed the suggested design: every fresh launch writes a `maestro-code-mode` file (`on`/`off`) into the worker's transcript directory; `--resume` reads it first, then the worker record, then `maestro.json`.
- The epic worker record is untouched: `code_mode` stays display-only and `manager_approval` / `approvals_in_manager` stay first-write-wins (a test shows a fresh relaunch leaves them unchanged).
- An unreadable file, or one that says anything but `on`/`off`, counts as absent.

## Touches
- `apps/maestro/src/core/worker-runtime.ts` (save, read and source-resolution helpers), `apps/maestro/src/core/plugin-entries/maestro-worker-runtime.ts` (exports)
- `plugins/maestro/scripts/maestro-worker-runtime.cjs` (launcher `run` command) and the generated `lib/maestro-worker-runtime.cjs`
- `apps/maestro/test/core/worker-code-mode-cli-187.test.ts`
- plugin version 0.16.38 to 0.16.39 (`plugin.json`, `.claude/maestro.json` runtimeVersion)
- Still to come: docs (@scribe), and `pnpm refresh:runtime` on the host for the `.claude/scripts` mirrors.

## Sibling impact
Overlaps 263 (launcher script, generated libs, `plugin.json`): merge order 263 then 264, so 264 rebases and rebuilds the lib.

## Questions
None.
