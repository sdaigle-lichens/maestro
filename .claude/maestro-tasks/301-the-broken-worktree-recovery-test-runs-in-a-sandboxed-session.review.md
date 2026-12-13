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

## Proposed commit (commit stop)

Branch `task-301`, on top of 669dec1c. Files staged by path (11):

- apps/maestro/src/core/worktree.ts
- apps/maestro/test/core/worktree-broken-registration-281.test.ts
- plugins/maestro/.claude-plugin/plugin.json (0.16.63 → 0.16.64)
- plugins/maestro/scripts/lib/maestro-epic.cjs, maestro-session.cjs (generated)
- .claude/scripts/lib/maestro-epic.cjs, maestro-session.cjs (mirrors, from `pnpm refresh:runtime`)
- .claude/maestro.json (runtimeVersion 0.16.64, written by the refresh)
- .claude/skills/task-queue/SKILL.md, .claude/skills/task-queue/sub-concepts/epics.md (scribe)
- scribe-output/task-queue.ast.json (scribe extract)

Message:

```
fix(worktree): let the caller choose the recovery folder so the 281 test runs sandboxed

recoveryCommands takes an optional recoverDir, defaulting to
/tmp/maestro-recover-<branch>, so the printed commands are unchanged. The
281 test saves its recovery files under its own temp dir; new tests pin the
default and the quoting of a folder with an apostrophe and a space. Plugin
libs and their .claude/scripts mirrors rebuilt; maestro plugin 0.16.64.

Task: 301-the-broken-worktree-recovery-test-runs-in-a-sandboxed-session.md
```

## Verified

On the uncommitted tree over 669dec1c: 281 test 7/7 and parity 44/44 (51 passed), `just typecheck`
passed, eslint and prettier clean on the changed files (@test, @reviewer). Full verification left to
the landing.

Note: main is already at plugin.json 0.16.64; the landing's version step takes the next patch after
the rebase.
