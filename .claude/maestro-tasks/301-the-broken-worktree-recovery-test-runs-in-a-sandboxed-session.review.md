# 301 — direction brief (round 1)

## Goal

Let the 281 broken-worktree recovery test run inside a sandboxed session by letting the caller choose
the folder that holds the recovery files, while the commands printed for the user stay unchanged.

## Deviations

None from the ticket.

## Decisions

- `recoveryCommands(mainRoot, b, recoverDir = "/tmp/maestro-recover-<branch>")`: an optional third
  parameter with today's path as its default. Production callers (`formatBrokenRegistration`, the
  task-status sync report) pass nothing, so printed output is identical.
- The 281 test saves its recovery files in `<its temp dir>/recover`, removed in `afterEach`; every
  existing assertion is kept, plus a check that `work.patch` landed there.
- New tests: one pins the default `/tmp/maestro-recover-task-281` text in both `recoveryCommands` and
  `formatBrokenRegistration`; one checks a chosen folder replaces the default in every command.
- Plugin patch bump 0.16.63 → 0.16.64.

## Touches

- apps/maestro/src/core/worktree.ts (recoveryCommands)
- apps/maestro/test/core/worktree-broken-registration-281.test.ts
- plugins/maestro/scripts/lib/maestro-session.cjs, maestro-epic.cjs (rebuilt via `just plugin-libs`)
- plugins/maestro/.claude-plugin/plugin.json (version)
- Pending: `.claude/scripts/lib` mirrors — the sandbox blocks `pnpm refresh:runtime`; the user runs it.

## Sibling impact

The version bump to 0.16.64 may collide with a sibling task that also bumps patch; per the ticket, a
later merger takes the next patch. No other shared surface.

## Questions

None.
