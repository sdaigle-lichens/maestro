# 356 — manager review (round 1): direction brief

## Goal
recordedInstall() (protected-plugin.ts) picks the installed_plugins.json maestro record that applies to this project; code and comment agree; another project's record is never chosen. Unit tests for every record order.

## Deviations
- **Linked worktree:** the main checkout's *project*-scope record now applies to its verified linked worktrees (ranked: this project's own record > main checkout's project record > first user record > none). The ticket expected main's record to count as "another project" for a worktree. Source: Claude Code worktrees docs ("plugins installed at project scope from the main checkout also load in worktrees of the same repository"). Worktree verified through its gitdir back-pointer (verifiedCheckouts), so a repointed worktree does not count. Effect: task worktrees with main's project-scope record get the plugin hook form instead of being refused.
- hookDelivery's "for this project" check now shares the same predicate (installAppliesTo).

## Decisions
- Scoped record wins, whatever its position (docs: narrower scope overrides).
- Another project's record never applies; when it is the only one, the refusal reason names it.
- Several user records: first one (assumed, docs silent).
- Main's *local*-scope record for a worktree, or a worktree's record for main: does not apply (assumed, docs silent).
- All-or-nothing hook delivery (undeliveredHooks) unchanged. approval-guard installedMaestro, worker-runtime pinPlugins, manager-channels: separate readers, unchanged.

## Touches
apps/maestro/src/core/protected-plugin.ts (installAppliesTo, recordedInstall + comment), apps/maestro/src/core/hook-delivery.ts, new test/core/recorded-install-356.test.ts, test/core/refresh-runtime-script.test.ts ("cause 2" pinned the old bug), plugin.json 0.16.138 → 0.16.139, regenerated libs maestro-skill-availability.cjs, maestro-epic.cjs. Both src files are guarded (cold review due).

## Sibling impact
Shares plugin.json and libs/mirrors with 350 and 355 (later merge re-bumps, reruns refresh:runtime). refresh:runtime is left to the host; parity test after it. 353's workaround in refresh:runtime (stripping hooks) may become unnecessary for this repo's worktrees — not changed here.

## Questions
1. Accept the worktree deviation (follow Claude Code docs), or keep the ticket's rule (main's record never applies to a worktree)? The latter is a one-line change in installAppliesTo plus flipping its tests.

## Proposed commit (round 1 commit stop)
Base commit (HEAD before the commit): a12981de1da4d7a5bbb288745c56be7b4136146d. Files staged by path:
- .claude/maestro.json
- .claude/scripts/lib/maestro-epic.cjs
- .claude/scripts/lib/maestro-skill-availability.cjs
- .claude/skills/installing-maestro/SKILL.md
- .claude/skills/updating-maestro/SKILL.md
- apps/maestro/src/core/hook-delivery.ts
- apps/maestro/src/core/protected-plugin.ts
- apps/maestro/test/core/refresh-runtime-script.test.ts
- apps/maestro/test/core/recorded-install-356.test.ts
- plugins/maestro/.claude-plugin/plugin.json
- plugins/maestro/scripts/lib/maestro-epic.cjs
- plugins/maestro/scripts/lib/maestro-skill-availability.cjs
- scribe-output/installing-maestro.ast.json
- scribe-output/updating-maestro.ast.json

```
fix(plugin): pick the installed maestro record that applies to this project (356)

recordedInstall kept the first installed_plugins.json record when none was
scoped to the project, while its comment said the last, and could choose a
project- or local-scope record for another folder. The new installAppliesTo
ranks: this project's record > the main checkout's project-scope record for a
verified linked worktree (Claude Code worktrees docs; the user's choice) > the
first user record > none. Another project's record never applies. hookDelivery
shares the check; the all-or-nothing hook delivery rule is unchanged.

Tests for every record order; installing-maestro and updating-maestro skills
updated; plugin 0.16.139, libs and .claude/scripts mirrors refreshed.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

## Verified
On the uncommitted tree (worktree /Users/samueldaigle/Documents/gits/maestro-task-356) after the host ran `pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-356 refresh:runtime`: `just typecheck` passed; vitest on parity, recorded-install-356, hook-delivery-290, refresh-runtime-script, protected-copy-floor-319, installed-plugins-331 and protected-copy-289: 7 files, 159 tests passed. Lint and the Prettier check passed (reviewer). Full verification left to the landing.
