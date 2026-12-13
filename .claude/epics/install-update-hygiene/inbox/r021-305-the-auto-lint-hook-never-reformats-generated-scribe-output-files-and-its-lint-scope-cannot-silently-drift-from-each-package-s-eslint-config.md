# Report r021: 305-the-auto-lint-hook-never-reformats-generated-scribe-output-files-and-its-lint-scope-cannot-silently-drift-from-each-package-s-eslint-config.md

- Task: 305-the-auto-lint-hook-never-reformats-generated-scribe-output-files-and-its-lint-scope-cannot-silently-drift-from-each-package-s-eslint-config.md
- Written: 2026-12-13T23:36:31.455Z
- From session: install-update-hygiene-305

Outcome: task 305 done, committed on task-305 as 266287d6 (rebased onto main 4c7500a2), not merged yet.

Commit: 266287d6d77c5987707e2c60ee4d72c213d5cb86
Run on it: `pnpm verify` (verify_command) via `maestro-task-status.cjs tested --base 4c7500a2` -> exit 0. Full verification green on it. Log: .claude/logs/verify-20261213T233621.log

What changed:
- scribe-output/ excluded from Prettier (.prettierignore) and from the auto-lint hook; hook run leaves the file byte-identical.
- Design choice (a): scripts/check-auto-lint-scope.mjs, chained into the root `lint` script (justfile untouched), asks ESLint about every git-listed file and fails in both directions naming the file, .claude/hooks/auto-lint-format.json and the package's eslint.config.*. Hook matching exported as `rulesFor` so check and hook share globs.
- Pre-existing mismatches fixed (per manager verdict m008):
  - apps/maestro/eslint.config.js ignored a wrong routeTree.gen.ts path (now src/renderer/src/routeTree.gen.ts)
  - packages/eslint-config had no hook lint rule (added)
  - plugins/maestro/scripts/lib/maestro-tasks.cjs was linted by ESLint but skipped by the hook (now linted, still not formatted)
- New test apps/maestro/test/auto-lint-scope.test.ts (9 tests, unit project).
- .claude/rules/auto-lint-format.md describes the check and the scribe-output exclusion.

Findings / follow-ups:
- CLAUDE.md and apps/maestro/CLAUDE.md lint descriptions do not mention the new check (scribe did not edit CLAUDE.md without a user request).
- Two pre-existing over-long lines in .claude/hooks/auto-lint-format.mjs remain unformatted (sandbox blocks writing .claude/hooks); `! just format-file .claude/hooks/auto-lint-format.mjs` tidies it.
- No skill documents the auto-lint hook / lint wiring (backend flagged as a gap).

Post-mortem: none recorded (clean session; backend's missing payload was re-requested once).
Suggested ticket changes: none.
