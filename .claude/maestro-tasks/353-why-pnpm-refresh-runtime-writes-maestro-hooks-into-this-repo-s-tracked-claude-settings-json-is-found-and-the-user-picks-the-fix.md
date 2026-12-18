# Why pnpm refresh:runtime writes Maestro hooks into this repo's tracked .claude/settings.json is found, and the user picks the fix

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Run in a task worktree, pnpm refresh:runtime wrote all 29 Maestro hooks as project-local commands into the tracked .claude/settings.json, though this repo gets them from the enabled maestro plugin; workers had to leave the file out of their commits twice (task 348, questions q014 and q015; epic post-mortem p032). Step 1: confirm the cause and report it with evidence. Suspected, assumed and unverified: the installer's hook delivery is all-or-nothing on purpose (a published rule for end users), so when the installed plugin copy lacks a hook the branch registers (348 added one), every hook falls back to the project form; or a worktree's path does not match the project-scope install. Step 2: ask the user, through the epic's question flow, to choose between (a) keeping Maestro hook registrations out of this repo's settings.json during refresh:runtime, accepting that a hook new on a branch does not run here until the plugin is updated, and (b) keeping the write and documenting the exclusion for workers. Build only the chosen option. Under (a), only Maestro hook registrations are kept out: the installer's other edits to settings.json (permission rules, removal of retired hooks, migration to plugin hooks) still land. Keep the change project-side (the dev-only refresh script, its test, a doc line for (b)); the published installer and hook delivery are not changed. If the confirmed cause needs a plugin file, stop and ask the user instead of widening the scope.

## Acceptance criteria

- [ ] The done report names the confirmed cause with evidence
- [ ] The user's choice between (a) and (b) is recorded before anything is built, and only that option is built
- [ ] Under (a): a unit test (through the refresh script's injectable runner and hook delivery's env and home inputs) shows Maestro hook registrations kept out of settings.json while the installer's other settings.json edits still land; under (b): the exclusion is documented where workers read it
- [ ] No plugin file changes and no plugin.json bump; existing install tests stay green; a host check by the user is optional and reported in the done report

## Touched surfaces

- scripts/refresh-runtime.mjs and its test
- a doc line (option b only)
- parallel OK with 350 and with the guard-list task: project-side only, no plugin.json bump

## Blocked by

None — can start immediately

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q016 (2026-12-18T19:32:45.292Z)

Question:

> # Task 353: pick option (a) or (b)
>
> ## Confirmed cause (Step 1, no files changed)
>
> The installer's hook delivery is all-or-nothing, on purpose: `apps/maestro/src/core/hook-delivery.ts:12-13, 119-123`. Task 348 added `maestro-next-action` in plugin 0.16.120. When the installed plugin copy is older than that, it lacks that one hook, so delivery falls back to the project form, and `maestro-install.js:1585-1593` (`addMissingHooks`) writes all 26 Maestro hooks into `.claude/settings.json`. This was reproduced in a throwaway HOME: a plugin copy with every hook wrote 0 hooks; a copy missing next-action wrote 26.
>
> A second cause applies only with one entry order: `recordedInstall` (`protected-plugin.ts:271`) keeps the first entry in `installed_plugins.json`. If a project-scope entry for the main checkout comes before the user entry, every worktree gets the project form (`hook-delivery.ts:104-109`). That was reproduced too, but the container can't read the host's record to say whether it applies there.
>
> Both causes can be fixed project-side; no plugin file has to change.
>
> ## Question for the user
>
> Which option should task 353 build?
>
> - **(a) Keep Maestro hook registrations out of settings.json during `pnpm refresh:runtime`.** After the install step, `scripts/refresh-runtime.mjs` strips the Maestro hook entries using the plugin's existing `removeMaestroHooks`, and prints which ids it removed and why. Permission rules, retired-hook removal and plugin-hook migration still land. It covers both causes, and a unit test proves it.
>   *Trade-off:* a hook new on a branch does not run in this repo until the installed plugin is updated.
> - **(b) Keep the write and document the exclusion.** This adds one bullet to `.claude/rules/plugin-publishing.md`, which every session, workers included, loads: when refresh adds Maestro hook entries, don't commit them; commit only the file's other changes.
>   *Trade-off:* workers keep hand-excluding the file, as in q014 and q015.
>
> **If unanswered I would build (a):** it removes the recurring manual step, and the ticket accepts its cost.

Answer:

> User's choice for 353 (2026-12-18): build option (a). After its install step, scripts/refresh-runtime.mjs strips the Maestro hook entries from .claude/settings.json with the plugin's existing removeMaestroHooks and prints which ids it removed and why. Permission rules, retired-hook removal and the plugin-hook migration still land. Cover both causes (an older installed plugin, and a project-scope entry first in installed_plugins.json) with a unit test. The accepted cost: a hook that is new on a branch does not run in this repo until the installed plugin is updated. No plugin file changes, no version bump.
