# Commit request, task 424

Commit on task-424 in /Users/samuel-d/Documents/gits/maestro-task-424, base 98a90d1cb361d9e3d71621330168a6e61ef0b02c, HEAD before the commit 98a90d1cb361d9e3d71621330168a6e61ef0b02c.

## Message
feat: scan commits for secrets with a git hook and check plugin version bumps (task 424)

- .githooks/secret-scan.mjs: dependency-free scan with staged, tree and range modes
- .githooks/secret-scan-allowlist.json: exact file and rule pairs, each with a reason
- .githooks/install-git-hooks.mjs (just install-git-hooks): installs the pre-commit hook and a copy of the scan from the default branch
- scripts/plugin-version-check.mjs, scripts/verify-base.mjs, scripts/secret-scan-verify.mjs: run from the root lint script
- CI fetches history for the base; turbo test inputs; guarded files list
- plugin-publishing rule shortened to name the check

## Files (staged by path only)
- .claude/rules/plugin-publishing.md
- .claude/rules/use-just-commands.md
- .claude/skills/guard-design/guarded-files.txt
- .github/workflows/verify.yml
- justfile
- package.json
- turbo.json
- .githooks/install-git-hooks.mjs
- .githooks/secret-scan-allowlist.json
- .githooks/secret-scan.mjs
- apps/maestro/test/core/plugin-version-424.test.ts
- apps/maestro/test/core/secret-hook-424.test.ts
- apps/maestro/test/core/secret-hook-commit-424.test.ts
- apps/maestro/test/core/secret-scan-424.test.ts
- apps/maestro/test/helpers/git-repo-424.ts
- scripts/plugin-version-check.mjs
- scripts/secret-scan-verify.mjs
- scripts/verify-base.mjs

Nothing under plugins/ changes. This touches .claude/rules/ (plugin-publishing.md, use-just-commands.md) and .claude/skills/guard-design/guarded-files.txt, and adds a tracked git hooks folder (.githooks/).

## Verified
Uncommitted work on 98a90d1cb361d9e3d71621330168a6e61ef0b02c: pnpm --filter maestro typecheck passes; vitest on 4 files (secret-scan-424, secret-hook-424, plugin-version-424, secret-hook-commit-424): 147 passed. Cold review, test and final review passed. full verification left to the landing (tree mode and just lint pass only after this commit, since the allowlist is read from HEAD).
