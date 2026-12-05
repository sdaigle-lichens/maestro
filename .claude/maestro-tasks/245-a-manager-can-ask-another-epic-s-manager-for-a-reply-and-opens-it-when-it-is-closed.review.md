# Manager review brief: task 245

## Goal

A manager can mark a cross-epic note as needing a reply (`note --needs-reply`). When the receiving epic's manager is closed, the sender can open it (resume by recorded session id, else a fresh `/maestro-manager <slug>`) according to `open_closed_managers` (`ask` | `auto` | `never`) and `open_closed_managers_always`.

## Deviations

- Session id source (the task flagged it as unverified): it is read from `CLAUDE_CODE_SESSION_ID` through `resolveSessionId(null)`, the same way `ownName()` already does. A plain terminal has no id, so the CLI keeps whatever id is already recorded.
- Plugin version bumped 0.16.17 to 0.16.18 here although the task says whoever merges bumps; this may conflict at merge.
- No tests were written yet (the builders' roles forbid it); @test writes them next.

## Decisions

- New CLI commands in `maestro-epic.cjs`: `open-policy <slug>`, `open-manager <slug> [--json]` (refuses a live manager; prints `claude --resume '<id>'` or the fresh-session command, plus launch directory and tab label), `open-always <slug>` (idempotent). The skill runs the herdr steps; without herdr it prints the command.
- `show`, `reports` and `watch` mark a needs-reply note; a note without the flag is listed as before.
- `create --manager` and `set-manager` no longer print a `(session <id>)` suffix, so existing session-name hook tests keep passing; `show` prints the id.
- `/maestro` page gets a "Closed managers" card under the Worker runtime card: mode select, always-list with per-epic remove, Save writes only the two keys.

## Touches

- `apps/maestro/src/core/`: `epics.ts`, `config.ts`, `types.ts`, `contracts.ts`, `index.ts`, `plugin-entries/maestro-epic.ts`
- `apps/maestro/src/shared/ipc.ts`, `preload/index.ts`, `main/ipc.ts`
- `apps/maestro/src/renderer/src/routes/maestro.tsx`
- `plugins/maestro/skills/maestro-manager/SKILL.md` (new "A manager that is closed" section), `plugin.json`, generated libs, `.claude/skills/maestro-architecture/SKILL.md`

## Sibling impact

- `maestro-manager/SKILL.md` is shared with the doorbell and retire-watch tasks (246, 247): a text merge conflict is possible; the new section is self-contained.
- `plugin.json` version and the generated libs will conflict with any sibling that also rebuilds them; the rebuild-and-copy resolution applies.
- `.claude/scripts` mirrors are not refreshed (the container cannot write them): the parity test fails until the host runs `pnpm refresh:runtime`.

## Questions

- Is storing the manager's session id in the epic record, taken from `CLAUDE_CODE_SESSION_ID` and kept unchanged when it is missing, the intended design?
- Does the manager want the version bump kept in this branch, or removed for the merger to do?
