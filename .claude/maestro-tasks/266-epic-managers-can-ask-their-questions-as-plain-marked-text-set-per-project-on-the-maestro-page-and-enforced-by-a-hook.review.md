# Review 266: direction brief

## Goal
Epic managers can ask questions as plain marked text; per-project `manager_plain_questions` setting, toggle card on /maestro, PreToolUse hook on AskUserQuestion refusing menus in the manager session when on.

## Deviations
- Marker constant text is my choice: `MANAGER_QUESTION_MARKER = "[maestro-question]"` (task fixed no text). Owned by core/manager-question-gate.ts; not yet re-exported from core/index.ts (rail/page tasks can add it).
- core/hook-arbitration.ts not edited: the new hook is listed in the install manifest names, so the plugin copy stands down by name, as for the worker gate.
- "The answer to a worker's approval request" is implemented as: allow a marked escalation question and approval-style prompts (commit/merge). Tested with a commit prompt only.
- plugin.json bumped 0.16.39 -> 0.16.40 (patch).

## Decisions
- Lookup by `manager.session_id` (epics.ts `epicOfManagerSession`), so renames are covered.
- Fail open on any error, stale or throwing bundle, non-JSON input.
- Card follows ManagerChannelsCard; renderer test is source-level (no jsdom).

## Touches
core: types, contracts, config (reader + merge arm), index, manager-question-gate (new), epics, install, hook-registrations, plugin-entries/maestro-epic. plugin: maestro-manager-question-gate.js (new), maestro-install.js, hooks.json, plugin.json, maestro-manager SKILL.md, regenerated scripts/lib. IPC: shared/ipc, preload, main/ipc. Renderer: routes/maestro.tsx. Docs: maestro-config-model SKILL.md. Tests: core and renderer manager-plain-questions-266.

## Sibling impact
Other tasks bumping plugin.json / rebuilding libs (212, 213, 217) overlap: second merger rebases, rebuilds libs, re-bumps. Rail/page tasks read the marker constant.

## Questions
- Is `[maestro-question]` acceptable as the marker text for the rail/page tasks?
- Should the marker be re-exported from core/index.ts now?
- Pending on host: `! pnpm refresh:runtime` (parity test fails 2 until then).
