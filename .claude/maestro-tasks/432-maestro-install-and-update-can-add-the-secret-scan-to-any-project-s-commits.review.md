# 432 — manager review, round 1 (direction brief)

## Goal
The secret-scan pre-commit hook moves into the published plugin as the only copy. Install and update offer it through a new `secret_scan` setting, asked once. The terminal installer and the app share one code path.

## Deviations
- Plugin version is 0.16.182: main moved to 0.16.181 after this task's base.
- The old installer's API is gone, so `secret-hook-424.test.ts` was rewritten (not only moved to new import paths) and the commit test was adapted. @backend added no new tests; the acceptance tests are left to @test.
- `secret_scan` is left unset in this repo's `maestro.json`, so the post-merge update here asks the question.

## Decisions
- A `pre-commit` left by this repo's old installer counts as Maestro's and is replaced.
- `uninstallPlan` (the app's uninstall preview) does not list the hook files yet. Open question below.

## Touches
- apps/maestro/src/core: new `secret-scan-hook.ts` (shared installer, setting, Step 0 check), `protected-plugin.ts`, install and uninstall, config model
- plugins/maestro/scripts: scan and hook installer (new), maestro-install.js, maestro-uninstall.js, maestro-check-runtime.cjs; regenerated lib/
- plugins/maestro/skills: maestro-install, maestro-update, maestro-uninstall
- .githooks (old installer and scan removed, allowlist kept), scripts/secret-scan-verify.mjs, scripts/verify-base.mjs, justfile, .claude/rules/use-just-commands.md, guarded-files list
- apps/maestro/test/core: the 424 secret scan tests

## Sibling impact
- 429 shares the plugin version, generated libs and mirrors: whoever merges second merges main, bumps again and rebuilds.
- This repo's `.claude/scripts` mirrors are stale until `pnpm refresh:runtime` runs on the host; `parity.test.ts` fails until then.
- `protected-plugin.ts` changed, so the landing needs the extra test line from sandbox-skipped-tests.

## Questions
1. Should the app's uninstall preview (`uninstallPlan`) list the hook files in this task, or go to a follow-up?
2. Is it right that the old repo-local `pre-commit` is treated as Maestro's and replaced?
