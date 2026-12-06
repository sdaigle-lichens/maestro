# Manager review brief — task 249

## Goal
A `manager_channels` boolean in maestro.json (default off), a toggle on the /maestro page, the channel flag on Maestro's own manager launches, and a blocked-channels warning.

## Deviations
- Check (a): the app cannot read the org channelsEnabled policy (computed inside Claude Code from managed settings and account type). Settled by static inspection of the binary and the worker's own ~/.claude files, not by a live login probe. The page therefore warns from a manager-reported record, written only by the new command `maestro-epic.cjs channel-blocked <slug> [--from <name>] [--clear]` into the gitignored .claude/maestro_channels_blocked.json.
- Check (b): the start dialog cannot be skipped or pre-accepted. The page and the open-manager output say an auto-opened manager waits at it.
- The manual start command on the page shows a literal `<epic>` placeholder, because the renderer must not import core/manager-channels.ts; core exports managerStartCommand(slug, marketplace) for a per-epic command.
- Plugin version 0.16.25 as the manager instructed.

## Decisions
- The flag is appended last (it is variadic). The marketplace comes from ~/.claude/plugins/installed_plugins.json; zero or several candidates leave the command unchanged and report unknown-marketplace.
- Only a boolean true enables the setting; off deletes the key.
- 247's delivery check in the manager skill is kept whatever the setting says.

## Touches
core: manager-channels.ts (new), epics.ts, config.ts, types.ts, contracts.ts, index.ts, plugin-entries/maestro-epic.ts; main/ipc.ts, shared/ipc.ts, preload; renderer routes/maestro.tsx; plugin maestro-epic.cjs, lib bundles, maestro-manager SKILL.md, plugin.json; .gitignore; EPIC.md (both check answers).

## Sibling impact
Task 245/247/250 touch the same launch and manager skill text; this task merges first among 249 and 250, later ones rebase and bump again. Mirrors need `! pnpm refresh:runtime` on the host (2 parity failures until then).

## Questions
Is the `<epic>` placeholder in the page's manual command acceptable, or should the page list a command per open epic?
