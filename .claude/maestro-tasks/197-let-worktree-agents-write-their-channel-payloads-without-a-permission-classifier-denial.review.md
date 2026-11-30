# Review 197: direction brief (round 1)

## Goal

Stop worktree subagents' channel payload writes from being left to the permission classifier.

Cause found (from Claude Code's permissions docs; not reproduced against a live classifier):

1. The old rule `Write(/.claude/channels/**)` never matched. File rules are checked as `Edit(path)`, and a `Write(path)` rule is accepted but inert.
2. A single leading slash anchors at the session's primary working directory, so a session started in a worktree never covered the main-checkout absolute paths shown to agents since task 163.
3. The task 104 fallback uses the same Write tool, from the same session, under the same dead rule, so it hit the same denial (inferred).
4. Which path the 194 agents wrote is still unknown.

## Deviations

- The hypothesis was only partly right: a second, deeper cause was found (the `Write` rule never matched).
- No `plugin-entries/*.ts` changed, so no generated libs change.
- `handoff-channels.ts` and `maestro-channel-write-guard.js` are untouched: the guard already accepts the absolute path.

## Decisions

- Both installers write two allow rules: `Edit(/.claude/channels/**)` and `Edit(//<main checkout real path>/.claude/channels/**)`.
- The old `Write(...)` rule is removed on re-install or /maestro-update, and uninstall removes the current, absolute and old rules.
- An install run from a linked worktree still names the main checkout (via the git common dir).
- The absolute rule is machine-specific and lands in the committed `.claude/settings.json`; on another machine it does nothing until an install there adds its own.
- plugin.json 0.15.26 to 0.15.27.

## Touches

- `apps/maestro/src/core/install.ts`, `uninstall.ts`
- `plugins/maestro/scripts/maestro-install.js`, `maestro-uninstall.js`
- `plugins/maestro/.claude-plugin/plugin.json`
- the `maestro-install` and `maestro-update` skills, and the orchestrator template line about the fallback
- tests: `apps/maestro/test/core/channel-allow-rule.test.ts` (new), `install.test.ts`, `install-ignore-mode.test.ts`
- concept skills left for @scribe: `maestro-architecture` (channels.md), `installing-maestro`

## Sibling impact

- plugin.json is shared with other open tasks (196, 188, 191, 187): whoever merges later takes the next patch.
- Settings with the old rule are migrated by a re-install.

## Questions

- Manager escalation (the user's decision): the absolute rule `Edit(//<main checkout real path>/.claude/channels/**)` goes into the COMMITTED `.claude/settings.json` of every project that installs Maestro. That puts a machine-specific path (with the home directory name) in a shared file, so each developer's install rewrites it (churn, conflicts, leaked local paths). Options: (a) keep it in `.claude/settings.json` as built; (b) put the absolute rule in the gitignored `.claude/settings.local.json` and keep only the portable `Edit(/.claude/channels/**)` in the committed file; (c) another option.
- Merge note from the manager: 196 also changes the orchestrator template, so the overlap is more than plugin.json; whichever lands first, the other rebases and rebuilds.

## Changed

- Installers and uninstallers (app and plugin), the two install skills, the orchestrator template line, plugin.json 0.15.27, tests, and the refreshed `.claude/` mirrors (`maestro.json`, `settings.json`, rendered `SKILL.md`). Concept-skill notes are still to do (@scribe).

## Did

- @backend: established the cause, wrote the fix and tests.
- Manager: escalated to this human review.
- Not yet run: @test, @reviewer, @scribe.

## Deviations from the ticket

- None beyond the second cause found (the `Write` rule never matched).

## Verified

- Worktree HEAD fa5a3f3 plus the uncommitted working-tree changes (nothing is committed yet): `just verify` green (lint, check, typecheck, 216 test files, 4319 passed, 5 skipped) after `pnpm refresh:runtime`, and the parity test passes.
