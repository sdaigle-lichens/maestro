# Task 314 — direction brief (round 1)

## Goal

Landing must work when the default branch name (e.g. `dev`) is also a tracked folder: no branch or revision name may ever be read as a path by git.

## Deviations

- Also fixed `git diff HEAD` calls (a tracked top-level file named `HEAD` breaks them the same way) and covered that in the test. Small scope widening, same bug class.
- merge-plan, mark-merged and worker-worktree already passed before the fix; the test covers them anyway. The failing-before-fix cases are rebase, switch-back and the HEAD-file merge.

## Decisions

- `--` after revisions for path-taking commands (diff, log, rev-list, reset). `trustPlanFor` branch tip uses `rev-parse --verify --quiet <branch>^{commit}`.
- Commands that never take paths (merge, rebase, switch, merge-base, merge-tree, worktree add, cat-file/show `rev:path`, rev-parse --verify) were judged already safe and left alone; `switch --` would mean a path.
- Plugin 0.16.79 → 0.16.80 (patch).

## Touches

- apps/maestro/src/core/landing-guards.ts, landing-plan.ts, landing.ts, rebase-guard.ts
- plugins/maestro/scripts/maestro-task-status.cjs (hand-written)
- plugins/maestro/scripts/lib/maestro-session.cjs, maestro-epic.cjs (regenerated)
- plugins/maestro/.claude-plugin/plugin.json
- new: apps/maestro/test/core/landing-dev-branch-314.test.ts (real fixture repo)

## Sibling impact

- Task 289 (containerized-workers) shares plugin version, libs and maestro-task-status.cjs: whoever merges second rebases, rebuilds and re-bumps (as the ticket says).
- `.claude/scripts` mirrors need `! pnpm refresh:runtime` from the user before the parity test.

## Questions

None.

## Commit stop (proposed)

Branch `task-314`, on top of 038b254a. Stages exactly these files, by path:

- apps/maestro/src/core/landing-guards.ts, landing-plan.ts, landing.ts, rebase-guard.ts
- apps/maestro/test/core/landing-dev-branch-314.test.ts (new)
- plugins/maestro/.claude-plugin/plugin.json (0.16.79 → 0.16.80)
- plugins/maestro/scripts/maestro-task-status.cjs, scripts/lib/maestro-session.cjs, scripts/lib/maestro-epic.cjs
- .claude/scripts/maestro-task-status.cjs, .claude/scripts/lib/maestro-session.cjs, .claude/scripts/lib/maestro-epic.cjs (refresh:runtime mirrors)
- .claude/maestro.json (runtimeVersion 0.16.80)
- .claude/skills/workers-and-landing/SKILL.md, sub-concepts/landing-code.md, scribe-output/workers-and-landing.ast.json (scribe)

Message:

```
fix(landing): end git revisions with -- so a default branch named like a tracked folder lands (task 314)

A project whose default branch `dev` also tracks a `dev/` folder failed to land:
`git diff` and `git log` read `dev` as ambiguous. Every landing git call that takes a
revision and can also take paths now ends it with `--` (pathsChangedBetween, the
HEAD diffs incl. snapshotCheckout, log, rev-list, reset); trustPlanFor resolves the
branch tip with `rev-parse --verify <branch>^{commit}`. Real-repo regression test with
a `dev` default branch + `dev/` folder and a tracked `HEAD` file. Plugin 0.16.80.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

## Verified

- Commit: the one above (not yet made; HEAD 038b254a + this diff).
- Run: `just typecheck` (pass); landing-dev-branch-314, parity, worktree-merge tests (68 passed); 46 affected landing/merge/rebase/worker test files (871 passed, 5 skipped); reviewer re-review SUCCESS.
- Full verification left to the landing (the recorded `tested` run before the merge).

## Merge stop (proposed)

- Commit: `task-314` at 64f699818b00 (cab8c8b8 rebased onto main 20bac77f; 0 behind main, merges clean).
- Rebase conflicts: workers-and-landing SKILL.md stamp (took main's) and scribe-output/workers-and-landing.ast.json (took main's, re-extracted by @scribe) — per the user's choice.
- After the rebase: libs rebuilt (unchanged), parity + regression + worktree-merge tests 68 passed.
- Verified: `pnpm verify` via `tested --base 20bac77f` on 64f699818b00: exit 0, recorded GREEN. **Full verification green on it.**
- Plan (`merge-plan`, MERGE-PLAN READY): one step, `maestro-task-status.cjs merge 314-…` (--no-ff into main, removes the worktree and branch, records the landing). It is SANDBOX-BLOCKED from the worker, so the user runs it with `!`. Bookkeeping files (epic inbox r033–r035, post-mortem.json, state.json, this review file, status.json) are committed by the merge itself. No local changes to set aside.
- Done report: r035.
