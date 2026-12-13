## Goal

Generated scribe-output/*.json are never reformatted by the auto-lint hook, and drift between the hook's lint scope and each package's ESLint config is caught.

## Deviations

- Design choice: option (a), a check script (`scripts/check-auto-lint-scope.mjs`) chained into the root `lint` script, not option (b) (hook deriving scope from ESLint). Reason: (b) would spawn ESLint on every edit and need a justfile change to `lint-file` (shared with 299) undoing 302's strict NOT-linted behaviour.
- The check found 6 real existing mismatches, fixed in this task: apps/maestro eslint config ignored a wrong routeTree.gen.ts path (now `src/renderer/src/routeTree.gen.ts`); `packages/eslint-config` got a hook lint rule; `plugins/maestro/scripts/lib/maestro-tasks.cjs` (hand-written, linted by root config) is now covered by the plugin lint rule (the lib ignore moved to the format rule only).

## Decisions

- Check reuses the hook's own matching via an exported `rulesFor` in `.claude/hooks/auto-lint-format.mjs` (hook runs only when executed directly), so check and hook cannot disagree on globs.
- Check walks `git ls-files` (tracked + untracked-not-ignored) and asks the ESLint `just lint-file` would use whether each file is ignored / has rules; fails both directions naming the file, the hook JSON and the package's eslint.config.
- scribe-output: `/scribe-output/` in .prettierignore "Generated code" section, plus `scribe-output/**` in the hook's global ignore.
- justfile unchanged.

## Touches

.claude/hooks/auto-lint-format.json, .claude/hooks/auto-lint-format.mjs, .claude/rules/auto-lint-format.md, .prettierignore, package.json (root lint script), scripts/check-auto-lint-scope.mjs (new), apps/maestro/eslint.config.js.

## Sibling impact

- 299 (containerized-workers) shares the justfile: untouched here.
- Root `lint` (so `just lint` / `just verify`) now also runs the scope check (~2 s).

## Proposed commit (commit stop, on task-305, parent c18f627b)

Files staged by path: .claude/hooks/auto-lint-format.json, .claude/hooks/auto-lint-format.mjs, .claude/rules/auto-lint-format.md, .prettierignore, apps/maestro/eslint.config.js, package.json, scripts/check-auto-lint-scope.mjs (new), apps/maestro/test/auto-lint-scope.test.ts (new).

```
fix(lint): auto-lint hook skips scribe-output, lint scope checked against ESLint (305)

- scribe-output/ excluded from Prettier (.prettierignore) and from the hook
- scripts/check-auto-lint-scope.mjs, run by the root lint, fails naming the hook
  config and the package eslint config when their scopes drift (both directions)
- hook matching exported as rulesFor so the check reuses it
- fixes the mismatches it found: apps/maestro routeTree.gen.ts ignore path,
  a hook lint rule for packages/eslint-config, lint coverage for
  plugins/maestro/scripts/lib/maestro-tasks.cjs
- apps/maestro/test/auto-lint-scope.test.ts covers the check and the exclusion
- auto-lint-format rule describes the check

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

## Verified

On the uncommitted tree (parent c18f627b): `pnpm --filter maestro exec vitest run --project unit test/auto-lint-scope.test.ts` 9/9 passed; `just lint` green (scope check ok over 2521 files); `just typecheck` green; manual hook probes: clean file per rule exit 0, planted error per rule exit 2, scribe-output file unchanged. Full verification left to the landing.

## Merge plan (merge stop, task-305 at 266287d6 into main)

Committed as bdec7ab7, rebased onto main 4c7500a2 -> 266287d6. Full verification (`pnpm verify`, via `tested --base 4c7500a2`) green on 266287d6. merge-plan: READY, BEHIND 1 main merges=clean, bookkeeping files committed by the merge itself, one step:

    CLAUDE_PROJECT_DIR='/home/superadmin/gits/maestro' node '/home/superadmin/gits/maestro/.claude/scripts/maestro-task-status.cjs' merge 305-...md

It is SANDBOX-BLOCKED from the worker session, so the user runs it with `!`. --no-ff merge, worktree and branch removed, verify re-run only if the merged code differs from 266287d6.

## Questions

- Is fixing the 3 pre-existing mismatches (routeTree path, eslint-config rule, maestro-tasks.cjs coverage) inside this ticket acceptable, vs. splitting them out?
