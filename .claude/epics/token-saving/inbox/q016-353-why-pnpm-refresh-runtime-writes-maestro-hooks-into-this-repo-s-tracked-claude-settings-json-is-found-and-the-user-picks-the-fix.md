# Question q016: 353-why-pnpm-refresh-runtime-writes-maestro-hooks-into-this-repo-s-tracked-claude-settings-json-is-found-and-the-user-picks-the-fix.md

- Task: 353-why-pnpm-refresh-runtime-writes-maestro-hooks-into-this-repo-s-tracked-claude-settings-json-is-found-and-the-user-picks-the-fix.md
- Question file: .claude/maestro-tasks/notes/353-question-a-or-b.md
- Written: 2026-12-18T19:29:04.504Z
- From session: token-saving-353

# Task 353: pick option (a) or (b)

## Confirmed cause (Step 1, no files changed)

The installer's hook delivery is all-or-nothing, on purpose: `apps/maestro/src/core/hook-delivery.ts:12-13, 119-123`. Task 348 added `maestro-next-action` in plugin 0.16.120. When the installed plugin copy is older than that, it lacks that one hook, so delivery falls back to the project form, and `maestro-install.js:1585-1593` (`addMissingHooks`) writes all 26 Maestro hooks into `.claude/settings.json`. This was reproduced in a throwaway HOME: a plugin copy with every hook wrote 0 hooks; a copy missing next-action wrote 26.

A second cause applies only with one entry order: `recordedInstall` (`protected-plugin.ts:271`) keeps the first entry in `installed_plugins.json`. If a project-scope entry for the main checkout comes before the user entry, every worktree gets the project form (`hook-delivery.ts:104-109`). That was reproduced too, but the container can't read the host's record to say whether it applies there.

Both causes can be fixed project-side; no plugin file has to change.

## Question for the user

Which option should task 353 build?

- **(a) Keep Maestro hook registrations out of settings.json during `pnpm refresh:runtime`.** After the install step, `scripts/refresh-runtime.mjs` strips the Maestro hook entries using the plugin's existing `removeMaestroHooks`, and prints which ids it removed and why. Permission rules, retired-hook removal and plugin-hook migration still land. It covers both causes, and a unit test proves it.
  *Trade-off:* a hook new on a branch does not run in this repo until the installed plugin is updated.
- **(b) Keep the write and document the exclusion.** This adds one bullet to `.claude/rules/plugin-publishing.md`, which every session, workers included, loads: when refresh adds Maestro hook entries, don't commit them; commit only the file's other changes.
  *Trade-off:* workers keep hand-excluding the file, as in q014 and q015.

**If unanswered I would build (a):** it removes the recurring manual step, and the ticket accepts its cost.
