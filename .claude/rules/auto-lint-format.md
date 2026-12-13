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

A hook runs `prettier` on `*.ts`, `*.tsx`, `*.js`, `*.mjs`, `*.cjs`, `*.json`, `*.css` and `eslint` on code in `apps/maestro`, `packages/ui`, `packages/claude-fs` and `plugins/maestro/scripts` after each Write/Edit and fixes style: don't run them on those files. Run them yourself on files changed through Bash, markdown, `.claude/**` and the generated `plugins/*/scripts/lib/` bundles. While working, run only the type check and the tests your change affects; the full verification, `just verify`, runs once, at the landing (merge or PR), by whoever lands.

The hook's eslint globs and per-rule `ignore` lists mirror each package's `eslint.config.js` scope: change them in the same edit as that file.
