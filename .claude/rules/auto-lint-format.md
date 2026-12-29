---
paths:
  - "**/*.ts"
  - "**/*.tsx"
  - "**/*.js"
  - "**/*.mjs"
  - "**/*.cjs"
  - "**/*.json"
  - "**/*.css"
  - "plugins/maestro/scripts/*"
---

# Auto lint and format

A hook runs `prettier` on `*.ts`, `*.tsx`, `*.js`, `*.mjs`, `*.cjs`, `*.json`, `*.css` and `eslint` on code in `apps/maestro`, `packages/ui`, `packages/claude-fs`, `packages/eslint-config` and `plugins/maestro/scripts` after each Write/Edit and fixes style: don't run them on those files. `scribe-output/**` (the generated code-graph JSON) is ignored by the hook and by Prettier. Run them yourself on files changed through Bash, markdown, `.claude/**` and the generated `plugins/*/scripts/lib/` bundles. While working, run only the type check and the tests your change affects (`just affected-tests`); the full verification, `just verify`, runs once, at the landing (merge or PR), by whoever lands.

The hook's eslint globs and per-rule `ignore` lists (`.claude/hooks/auto-lint-format.json`) must cover exactly the files each `eslint.config.*` lints. `node scripts/check-auto-lint-scope.mjs`, part of `just lint` and `just verify`, asks ESLint about every repository file and fails, naming the file, the hook config and the ESLint config, when the hook would lint a file ESLint ignores or misses one ESLint lints.
