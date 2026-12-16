# The plugin installer writes settings atomically, and no protected-copy command is printed for an installed plugin too old to run it

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Two plugin-hardening fixes, both follow-ups of task 290. This is a plugin change: plugin.json patch bump, the generated libs rebuilt from their TypeScript sources, and the mirrors refreshed with `pnpm refresh:runtime` (a host step the user runs).

(a) Atomic writes in the plugin installer. Every file plugins/maestro/scripts/maestro-install.js writes that a session depends on is written atomically, as a temp file in the same folder followed by a rename: .claude/settings.json, .claude/settings.local.json, .claude/maestro.json and .git/info/exclude. Today they are overwritten in place, so a crash midway leaves a broken settings file, and with it every setting and hook. Reuse the shared `writeAtomic` from runtime-helpers.ts (task 213's helper) through a plugin-entry lib that maestro-install.js already loads (it already requires the session lib for compareRuntimeVersions). Export it there if needed and rebuild the libs. No hand-rolled copy in the script. Remember the rule that a .js hook script is copied into a project as .cjs: no require() that assumes the .js name.

(b) A too-old installed plugin copy. On 2026-12-16, `maestro-epic.cjs ready` printed a prepare line pinned to the installed copy 0.16.89, with `--project`, which that copy does not know. Running it printed 'maestro-task-status: unknown command'. `--project` first shipped in 0.16.92 (task 289). The protected-copy lookup in protected-plugin.ts (protectedPluginCopy) checks only that the script file exists, never the copy's version. Fix it there, not in `ready` alone: an installed maestro copy whose recorded version is older than the minimum the pinned commands need counts as no protected copy, with a `why` telling the user to update the plugin and reload plugins. Every consumer then follows the existing no-copy path: ready's prepare line, the sandbox excludedCommands written to settings.local.json, every printed `!` line, and 290's hookDelivery(). For hookDelivery, a project with only a too-old copy falls back to the project-form hooks. Reuse compareRuntimeVersions (runtime-version.ts, from 290) for the comparison. Keep the minimum version next to ENTRY_SHAPE, either one named floor with a comment saying every new or changed pinned entry raises it, or a minimum version per entry. Say in the done report which form was chosen.

(c) Added 2026-12-16, with the user's approval. `/maestro:maestro-update`, run in another project (acces-portail-email), handed the user three `!` commands. The installer and renderer lines named the installed copy (`~/.claude/plugins/cache/maestro/maestro/0.16.93/scripts/...`), but the first line, `maestro-sandbox-allow.cjs <project> --apply`, named this repository's `plugins/maestro/scripts/` folder, which any sandboxed session can write. A `!` command runs outside the sandbox, so every `!` line the install, update and uninstall flows print must name the protected installed copy, as the other two already do, or follow the no-copy path. Cause assumed, unverified: the plugin is installed from a directory marketplace pointing at this repository, and the skill's `${CLAUDE_PLUGIN_ROOT}` (maestro-update SKILL.md, the `maestro-sandbox-allow.cjs` steps) resolved to the source folder, while the other lines come from the protected-copy lookup. Confirm the cause first. Fix it where the line is built (the skill text should take that line from the script's protected-copy output, not from `${CLAUDE_PLUGIN_ROOT}`), across the maestro-install, maestro-update and maestro-uninstall skills.

## Acceptance criteria

- [ ] With a faked install record at 0.16.89, `ready` and the sandbox exclusions give the update-the-plugin message, not a `--project` line. At 0.16.92 and newer they print the pinned form as today.
- [ ] With a faked install record at 0.16.89, hookDelivery reports not protected, with the update-the-plugin reason, and install keeps the project-form hooks. At 0.16.92 and newer it behaves as on 290.
- [ ] A test makes the rename inside the shared atomic-write helper throw, and asserts the original file's bytes are unchanged and no temp file is left behind. A test shows every settings, maestro.json and exclude write maestro-install.js makes goes through that helper.
- [ ] Parity test green (pnpm --filter maestro exec vitest run test/core/parity.test.ts) after `pnpm refresh:runtime`.
- [ ] The done report lists one optional host check: run `ready` against an installed copy older than 0.16.92, possible only before the plugin is updated. It does not re-own 290's owed host checks.
- [ ] Every `!` line that the install, update and uninstall skills hand the user names the protected installed copy, never a sandbox-writable folder, including the `maestro-sandbox-allow.cjs` step. When there is no protected copy, the line follows the no-copy path. The done report states the confirmed cause of the repo-path line.
- [ ] Full verification green at the landing.

## Touched surfaces

- plugins/maestro/scripts/maestro-install.js
- apps/maestro/src/core/protected-plugin.ts
- apps/maestro/src/core/hook-delivery.ts (consumer behaviour, tests)
- apps/maestro/src/core/runtime-helpers.ts and runtime-version.ts (reuse, possibly an export)
- apps/maestro/src/core/plugin-entries/*.ts and plugins/maestro/scripts/lib/*.cjs (generated)
- .claude/scripts mirrors (via pnpm refresh:runtime)
- plugins/maestro/.claude-plugin/plugin.json (version, this task bumps)
- .claude/skills/installing-maestro (if the documented install writes change)
- plugins/maestro/skills/maestro-{install,update,uninstall}/SKILL.md and possibly plugins/maestro/scripts/maestro-sandbox-allow.cjs (part c). The new autonomous-decisions task also edits plugin skill text and the plugin version: whichever of the two merges second rebases and re-bumps.
- 292 merges last in the epic: this task merges before 292, and 292 rebases and re-bumps the version

## Blocked by

- `290-maestro-s-hooks-run-only-files-a-sandboxed-session-cannot-replace.md`
