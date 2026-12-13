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

## Proposed merge (merge stop)

Commit `5c65b34c` on `task-301`: the approved commit 2e1c8c7e rebased onto main 5c8fa13e. Changed
from what the commit stop approved, both from the rebase-conflict resolution the user approved in the
worker session:

- plugin.json `version` and .claude/maestro.json `runtimeVersion` are 0.16.66 (main had moved to
  0.16.65), not 0.16.64.
- scribe-output/task-queue.ast.json took main's copy and was regenerated with code-graph extract/apply.

Libs and mirrors rebuilt with `pnpm refresh:runtime` after the rebase (identical to the auto-merge).

Verified on 5c65b34c: parity + 281 test 51/51, `just typecheck` passed, `pnpm verify` exited 0 —
**full verification green on it** (recorded with `tested --base 5c8fa13e`).

Merge plan (`merge-plan`, READY): main is 1 commit ahead, merges clean. One step:
`maestro-task-status.cjs merge 301-…` (`--no-ff` into main, removes the worktree and branch, records
the landing; it re-runs the verification because main moved). The bookkeeping files it lists are
committed by the merge itself. The step is sandbox-blocked here, so the user runs it with `!`.

## Proposed merge, round 2 (merge stop)

The first merge run (approved for 5c65b34c) stopped on a conflict and changed nothing: main had moved
to 0.16.67 (tasks 222, 225, 275). The user merged main into the worktree (`git merge main`); the
only conflicts were plugin.json `version` and .claude/maestro.json `runtimeVersion`, both set to
**0.16.68**. Libs and mirrors rebuilt with `pnpm refresh:runtime` (no further changes).

New tip: merge commit `28efcdfc` on task-301 (contains main 16955b1b). Verified on it: parity + 281
test 51/51, `just typecheck` passed, `pnpm verify` exited 0 — **full verification green on it**
(recorded with `tested --base 16955b1b`).

Merge plan: READY, BEHIND 0, merges clean. One step: `maestro-task-status.cjs merge 301-…`; it will
skip its own verification run when the merged code is identical to 28efcdfc.
